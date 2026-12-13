mod gemini;

use super::{has_extension, read_config, MAX_CONTENT_BYTES};
use crate::{
    ai_cli::LaunchMode,
    models::{AgentId, CliKind, CliTarget},
    security::require,
    storage::{err, Result},
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::{btree_map::Entry, BTreeMap},
    env, fs,
    io::Write,
    path::{Path, PathBuf},
    process::Command,
};
use tempfile::{Builder, NamedTempFile, TempDir};

const CODEX_PROFILE_SUFFIX: &str = ".config.toml";
const CUSTOM_CONFIG: &str = "PROMPT_WAKEUP_MCP_CONFIG";
pub(in crate::ai_cli) const CUSTOM_PLACEHOLDER: &str = "{mcp_config}";

type Server = Map<String, Value>;
type Servers = BTreeMap<String, Server>;

pub(crate) enum McpConfig {
    Codex(NamedTempFile),
    Claude(NamedTempFile),
    Gemini(TempDir),
    Custom(NamedTempFile),
}

#[derive(Deserialize)]
struct JsonConfig {
    #[serde(rename = "mcpServers")]
    mcp_servers: Servers,
}

#[derive(Deserialize, Serialize)]
struct CodexConfig<T> {
    mcp_servers: T,
}

pub(super) fn validate(kind: AgentId, paths: &[String]) -> Result<()> {
    let servers = load(kind, paths)?;
    if kind == CliKind::Codex.into() {
        codex_config(&servers)?;
    }
    Ok(())
}

fn load(kind: AgentId, paths: &[String]) -> Result<Servers> {
    let is_codex = kind == CliKind::Codex.into();
    let extensions: &[_] = if is_codex {
        &["json", "toml"]
    } else {
        &["json"]
    };
    let mut servers = Servers::new();
    let mut budget = MAX_CONTENT_BYTES;
    for path in paths {
        let text = read_config(path, extensions, &mut budget)?;
        let entries = parse_servers(Path::new(path), &text, kind)?;
        merge_servers(&mut servers, entries, path)?;
    }
    Ok(servers)
}

fn parse_servers(path: &Path, text: &str, kind: AgentId) -> Result<Servers> {
    if has_extension(path, "toml") {
        let config = toml::from_str::<CodexConfig<Servers>>(text).map_err(|_| {
            format!(
                "TOML 파일의 [mcp_servers] 설정을 확인해 주세요. ({})",
                path.display()
            )
        })?;
        return normalize_codex_servers(path, config.mcp_servers, false);
    }
    let gemini_json;
    let text = if kind == CliKind::Gemini.into() {
        gemini_json = gemini::strip_json_comments(text);
        &gemini_json
    } else {
        text
    };
    let config = serde_json::from_str::<JsonConfig>(text).map_err(|error| {
        format!(
            "JSON 파일의 mcpServers 설정을 확인해 주세요. ({} · {}번째 줄)",
            path.display(),
            error.line()
        )
    })?;
    if kind == CliKind::Codex.into() {
        return normalize_codex_servers(path, config.mcp_servers, true);
    }
    Ok(config.mcp_servers)
}

fn normalize_codex_servers(path: &Path, mut servers: Servers, from_json: bool) -> Result<Servers> {
    for (name, server) in &mut servers {
        if from_json {
            convert_codex_json(server)
                .map_err(|error| format!("{error} ({} · {name})", path.display()))?;
        }
        if let Some(cwd) = server.get_mut("cwd") {
            make_cwd_absolute(path, cwd);
        }
    }
    Ok(servers)
}

fn make_cwd_absolute(config: &Path, cwd: &mut Value) {
    let Some(path) = cwd.as_str().map(Path::new) else {
        return;
    };
    if !path.as_os_str().is_empty() && path.is_relative() && !path.starts_with("~") {
        let parent = config.parent().expect("absolute config file has a parent");
        *cwd = Value::String(parent.join(path).to_string_lossy().into_owned());
    }
}

fn convert_codex_json(server: &mut Server) -> Result<()> {
    if let Some(transport) = server.remove("type") {
        require(
            matches!(
                transport.as_str(),
                Some("stdio" | "http" | "streamable-http")
            ),
            "Codex CLI는 stdio와 Streamable HTTP MCP 서버를 지원합니다.",
        )?;
    }
    if let Some(headers) = server.remove("headers") {
        server.entry("http_headers").or_insert(headers);
    }
    if let Some(url) = server.remove("httpUrl") {
        server.entry("url").or_insert(url);
    }
    Ok(())
}

fn merge_servers(servers: &mut Servers, entries: Servers, path: &str) -> Result<()> {
    for (name, server) in entries {
        require(
            !name.trim().is_empty(),
            &format!("MCP 서버 이름을 확인해 주세요. ({path})"),
        )?;
        match servers.entry(name) {
            Entry::Vacant(entry) => {
                entry.insert(server);
            }
            Entry::Occupied(entry) => {
                return Err(format!(
                    "MCP 서버 이름이 중복됩니다. ({} · {path})",
                    entry.key()
                ))
            }
        }
    }
    Ok(())
}

fn codex_config(servers: &Servers) -> Result<String> {
    toml::to_string(&CodexConfig {
        mcp_servers: servers,
    })
    .map_err(|_| "Codex CLI용 MCP 프로필을 만들 수 없습니다. 서버 설정을 확인해 주세요.".into())
}

pub(in crate::ai_cli) fn prepare(
    target: &CliTarget,
    mode: LaunchMode,
    scratch: &Path,
) -> Result<Option<McpConfig>> {
    let agent = &target.agent;
    let servers = match mode {
        LaunchMode::Task => load(agent.cli, &agent.integrations.mcp_files)?,
        LaunchMode::Plan => Servers::new(),
    };
    let custom_config_argument = agent.cli_options.as_ref().is_some_and(|options| {
        options
            .arguments
            .iter()
            .any(|value| value == CUSTOM_PLACEHOLDER)
    });
    if servers.is_empty() && !custom_config_argument {
        return Ok(None);
    }
    let config = match agent.cli {
        AgentId::BuiltIn(CliKind::Codex) => McpConfig::Codex(codex_profile(target, &servers)?),
        AgentId::BuiltIn(CliKind::Claude) => McpConfig::Claude(json_config(scratch, servers)?),
        AgentId::BuiltIn(CliKind::Gemini) => {
            let workspace = Path::new(&target.working_directory);
            McpConfig::Gemini(gemini::prepare(
                scratch,
                &gemini::home(workspace)?,
                servers,
            )?)
        }
        AgentId::Custom(_) => McpConfig::Custom(json_config(scratch, servers)?),
    };
    Ok(Some(config))
}

fn json_config(scratch: &Path, servers: Servers) -> Result<NamedTempFile> {
    let bytes = serde_json::to_vec(&serde_json::json!({ "mcpServers": servers })).map_err(err)?;
    write_temp(scratch, ".json", &bytes)
}

fn codex_profile(target: &CliTarget, servers: &Servers) -> Result<NamedTempFile> {
    let home = codex_home(Path::new(&target.working_directory))?;
    write_temp(
        &home,
        CODEX_PROFILE_SUFFIX,
        codex_config(servers)?.as_bytes(),
    )
}

fn codex_home(workspace: &Path) -> Result<PathBuf> {
    if let Some(path) = env::var_os("CODEX_HOME").filter(|path| !path.is_empty()) {
        return Ok(workspace.join(path));
    }
    let home = dirs::home_dir()
        .ok_or("Codex CLI 설정 폴더를 찾을 수 없습니다.")?
        .join(".codex");
    fs::create_dir_all(&home).map_err(err)?;
    Ok(home)
}

fn write_temp(directory: &Path, suffix: &str, contents: &[u8]) -> Result<NamedTempFile> {
    let mut file = Builder::new()
        .prefix("prompt-wakeup-")
        .suffix(suffix)
        .tempfile_in(directory)
        .map_err(|error| format!("MCP 임시 설정 파일을 만들 수 없습니다. {error}"))?;
    file.write_all(contents).map_err(err)?;
    Ok(file)
}

impl McpConfig {
    pub(in crate::ai_cli) fn configure_arguments(
        &self,
        arguments: &mut Vec<String>,
        path_arguments: &mut Vec<String>,
    ) -> Result<()> {
        match self {
            Self::Codex(file) => {
                let profile = file
                    .path()
                    .file_name()
                    .and_then(|name| name.to_str())
                    .and_then(|name| name.strip_suffix(CODEX_PROFILE_SUFFIX))
                    .ok_or("Codex CLI의 MCP 프로필 이름을 확인할 수 없습니다.")?;
                arguments.splice(1..1, ["--profile".into(), profile.into()]);
            }
            Self::Claude(file) => {
                let path = config_path(file)?;
                arguments.extend(["--mcp-config".into(), path.into()]);
                path_arguments.push(path.into());
            }
            Self::Gemini(_) => {}
            Self::Custom(file) => {
                let path = config_path(file)?;
                for value in arguments
                    .iter_mut()
                    .filter(|value| value.as_str() == CUSTOM_PLACEHOLDER)
                {
                    *value = path.to_owned();
                }
                path_arguments.push(path.into());
            }
        }
        Ok(())
    }

    pub(in crate::ai_cli) fn configure_environment(&self, command: &mut Command) {
        match self {
            Self::Gemini(home) => {
                command.env("GEMINI_CLI_HOME", home.path());
            }
            Self::Custom(file) => {
                command.env(CUSTOM_CONFIG, file.path());
            }
            _ => {}
        }
    }
}

fn config_path(file: &NamedTempFile) -> Result<&str> {
    file.path()
        .to_str()
        .ok_or_else(|| "MCP 설정 파일 경로를 전달할 수 없습니다.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codex_loads_only_mcp_tables_from_json_and_toml() {
        let directory = tempfile::tempdir().unwrap();
        let paths = [
            test_config(
                directory.path(),
                "stdio.toml",
                r#"
approval_policy = "never"

[mcp_servers.local]
command = "example"
cwd = "./examples"
"#,
            ),
            test_config(
                directory.path(),
                "http.json",
                r#"
{"mcpServers":{"remote":{"type":"http","url":"https://example.com/mcp","headers":{"Header":"sample"}}}}
"#,
            ),
        ];
        let servers = load(CliKind::Codex.into(), &paths).unwrap();
        let text = codex_config(&servers).unwrap();
        let profile: toml::Table = toml::from_str(&text).unwrap();
        let merged = &profile["mcp_servers"];
        assert_eq!(
            (profile.get("approval_policy"), merged["remote"].get("type")),
            (None, None)
        );
        assert_eq!(merged["local"]["command"].as_str(), Some("example"));
        let cwd = Path::new(merged["local"]["cwd"].as_str().unwrap());
        assert_eq!(cwd, directory.path().join("examples"));
        assert_eq!(
            merged["remote"]["http_headers"]["Header"].as_str(),
            Some("sample")
        );
    }

    #[test]
    fn codex_profile_is_passed_by_name_and_removed_on_drop() {
        let directory = tempfile::tempdir().unwrap();
        let file = write_temp(directory.path(), CODEX_PROFILE_SUFFIX, b"[mcp_servers]").unwrap();
        let path = file.path().to_path_buf();
        let mut args = vec!["exec".into(), "-".into()];
        McpConfig::Codex(file)
            .configure_arguments(&mut args, &mut Vec::new())
            .unwrap();
        assert_eq!(args[1], "--profile");
        assert_eq!(
            path.file_name().unwrap(),
            format!("{}{}", args[2], CODEX_PROFILE_SUFFIX).as_str()
        );
        assert_eq!(args[3], "-");
        assert!(!path.exists());
    }

    #[test]
    fn duplicate_server_names_report_the_second_file() {
        let directory = tempfile::tempdir().unwrap();
        let content = r#"{"mcpServers":{"shared":{"command":"example"}}}"#;
        let paths = [
            test_config(directory.path(), "first.json", content),
            test_config(directory.path(), "second.json", content),
        ];
        let error = load(CliKind::Claude.into(), &paths).unwrap_err();
        assert!(error.contains("shared"));
        assert!(error.contains("second.json"));
    }

    fn test_config(directory: &Path, name: &str, content: &str) -> String {
        let path = directory.join(name);
        fs::write(&path, content).unwrap();
        path.to_str().unwrap().into()
    }
}
