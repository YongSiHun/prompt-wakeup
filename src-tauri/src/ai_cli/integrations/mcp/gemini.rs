use super::{Servers, MAX_CONTENT_BYTES};
use crate::{
    ai_cli::integrations::read_text,
    storage::{atomic, err, files::open_regular, Result},
};
use serde_json::{Map, Value};
use std::{
    env, fs, io,
    path::{Path, PathBuf},
};
use tempfile::{Builder, TempDir};

// Gemini validates system settings as administrator-owned. Load these servers
// at user scope via a private CLI home for the invocation instead.
pub(super) fn prepare(scratch: &Path, original: &Path, servers: Servers) -> Result<TempDir> {
    let home = Builder::new()
        .prefix("gemini-")
        .tempdir_in(scratch)
        .map_err(err)?;
    let source = original.join(".gemini");
    let directory = home.path().join(".gemini");
    fs::create_dir(&directory).map_err(err)?;
    let settings = merged_settings(&source.join("settings.json"), servers)?;
    atomic(&directory.join("settings.json"), &settings)?;
    copy_user_state(&source, &directory)?;
    copy_if_present(&original.join(".env"), &home.path().join(".env"))?;
    copy_if_present(&original.join(".agents"), &home.path().join(".agents"))?;
    Ok(home)
}

pub(super) fn home(workspace: &Path) -> Result<PathBuf> {
    if let Some(path) = env::var_os("GEMINI_CLI_HOME").filter(|path| !path.is_empty()) {
        return Ok(workspace.join(path));
    }
    dirs::home_dir().ok_or_else(|| "Gemini CLI 설정 폴더를 찾을 수 없습니다.".into())
}

fn merged_settings(path: &Path, servers: Servers) -> Result<Map<String, Value>> {
    let mut settings = read_settings(path)?;
    let entries = settings
        .entry("mcpServers")
        .or_insert_with(|| Value::Object(Map::new()))
        .as_object_mut()
        .ok_or("Gemini CLI 사용자 설정의 mcpServers 형식을 확인해 주세요.")?;
    entries.extend(
        servers
            .into_iter()
            .map(|(name, server)| (name, Value::Object(server))),
    );
    Ok(settings)
}

fn read_settings(path: &Path) -> Result<Map<String, Value>> {
    let content = match read_text(path, MAX_CONTENT_BYTES) {
        Ok(text) => text,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Map::new()),
        Err(error) => {
            return Err(format!(
                "Gemini CLI 설정을 읽을 수 없습니다. ({}) {error}",
                path.display()
            ))
        }
    };
    let text = strip_json_comments(content.trim_start_matches('\u{feff}'));
    serde_json::from_str(&text).map_err(|_| {
        format!(
            "Gemini CLI 사용자 설정의 JSON 형식을 확인해 주세요. ({})",
            path.display()
        )
    })
}

fn copy_user_state(source: &Path, directory: &Path) -> Result<()> {
    // Keep user configuration, including CLI auth and policies, without copying
    // the CLI's past sessions or runtime caches.
    for entry in [
        ".env",
        "GEMINI.md",
        "oauth_creds.json",
        "google_accounts.json",
        "mcp-oauth-tokens.json",
        "a2a-oauth-tokens.json",
        "trustedFolders.json",
        "policy_integrity.json",
        "installation_id",
        "agents",
        "commands",
        "extensions",
        "policies",
        "skills",
        "acknowledgments",
    ] {
        copy_if_present(&source.join(entry), &directory.join(entry))?;
    }
    Ok(())
}

fn copy_if_present(source: &Path, destination: &Path) -> Result<()> {
    match fs::canonicalize(source) {
        Ok(source) => copy_entry(&source, destination, &mut Vec::new()).map_err(|error| {
            format!(
                "Gemini CLI 설정을 준비할 수 없습니다. ({}) {error}",
                source.display()
            )
        }),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(err(error)),
    }
}

fn copy_entry(source: &Path, destination: &Path, parents: &mut Vec<PathBuf>) -> io::Result<()> {
    let source = source.canonicalize()?;
    let metadata = fs::metadata(&source)?;
    if metadata.is_file() {
        // The destination inherits the app data directory's private ACL on Windows.
        let (mut file, _) = open_regular(&source)?;
        let mut output = fs::File::create_new(destination)?;
        io::copy(&mut file, &mut output)?;
        #[cfg(unix)]
        output.set_permissions(metadata.permissions())?;
        return Ok(());
    }
    if !metadata.is_dir() || parents.contains(&source) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "복사할 수 없는 파일 또는 순환 폴더 링크입니다.",
        ));
    }
    fs::create_dir(destination)?;
    parents.push(source.clone());
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        copy_entry(&entry.path(), &destination.join(entry.file_name()), parents)?;
    }
    parents.pop();
    Ok(())
}

// Gemini accepts // and /* */ comments in settings.json.
pub(super) fn strip_json_comments(mut text: &str) -> String {
    let mut json = String::with_capacity(text.len());
    while let Some(offset) = text.find(['/', '"']) {
        let (prefix, token) = text.split_at(offset);
        json.push_str(prefix);
        let (length, keep) = json_segment(token);
        let segment = &token[..length];
        if keep {
            json.push_str(segment);
        } else {
            json.push(' ');
            json.extend(segment.chars().filter(|&c| c == '\n'));
        }
        text = &token[length..];
    }
    json.push_str(text);
    json
}

fn json_segment(text: &str) -> (usize, bool) {
    if text.starts_with("//") {
        return (text.find('\n').unwrap_or(text.len()), false);
    }
    if let Some(comment) = text.strip_prefix("/*") {
        return comment
            .find("*/")
            .map_or((text.len(), true), |offset| (offset + 4, false));
    }
    if text.starts_with('"') {
        return (string_length(text), true);
    }
    (1, true)
}

fn string_length(text: &str) -> usize {
    let mut escaped = false;
    for (index, byte) in text.bytes().enumerate().skip(1) {
        if byte == b'"' && !escaped {
            return index + 1;
        }
        escaped = byte == b'\\' && !escaped;
    }
    text.len()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn gemini_uses_a_temporary_user_config_with_existing_settings_and_policies() {
        let original = tempfile::tempdir().unwrap();
        let scratch = tempfile::tempdir().unwrap();
        let source = original.path().join(".gemini");
        let policy = Path::new("policies").join("review.toml");
        fs::create_dir_all(source.join("policies")).unwrap();
        fs::write(source.join(&policy), "# test policy").unwrap();
        let base = r#"{
            // User settings may contain comments.
            "security":{"auth":{"selectedType":"gemini-api-key"}},
            "mcpServers":{"base":{"url":"https://example.com/base"}}
        }"#;
        fs::write(source.join("settings.json"), base).unwrap();
        let servers = serde_json::from_value(json!({
            "review": {"httpUrl":"https://example.com/review"}
        }))
        .unwrap();
        let temp = prepare(scratch.path(), original.path(), servers).unwrap();
        let home = temp.path().to_path_buf();
        let config = super::super::McpConfig::Gemini(temp);
        let mut command = std::process::Command::new("gemini");
        config.configure_environment(&mut command);
        assert!(command
            .get_envs()
            .any(|(key, value)| { key == "GEMINI_CLI_HOME" && value == Some(home.as_os_str()) }));

        let staged = home.join(".gemini");
        let settings = read_settings(&staged.join("settings.json")).unwrap();
        assert_eq!(
            (
                &settings["security"]["auth"]["selectedType"],
                settings["mcpServers"].as_object().unwrap().len(),
                fs::read_to_string(staged.join(policy)).unwrap().as_str(),
                fs::read_to_string(source.join("settings.json"))
                    .unwrap()
                    .as_str(),
            ),
            (&json!("gemini-api-key"), 2, "# test policy", base)
        );
        drop(config);
        assert!(!home.exists());
    }
}
