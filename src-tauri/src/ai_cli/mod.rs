#[cfg(target_os = "macos")]
mod environment;
mod install;
mod integrations;
mod login;
mod readiness;
mod user_path;
mod version;
use crate::{
    models::*,
    security::{require, SecurityValidator},
    storage::Result,
};
#[cfg(target_os = "macos")]
pub(crate) use environment::refresh_path;
pub(crate) use install::{
    installed_path as installation_executable, lock as lock_installation,
    prefix as installation_prefix, uninstall,
};
pub(crate) use integrations::{skill_context, validate_integrations};
pub use login::open_login;
pub use readiness::CliReadiness;
use std::{
    ffi::OsStr,
    path::{Path, PathBuf},
    process::Command,
};
pub(crate) use user_path::{register as register_user_path, unregister as unregister_user_path};
pub use version::version;

pub fn install_cli(root: &Path, kind: CliKind) -> Result<CliInfo> {
    install::install(root, kind).map(|info| with_installation(root, info))
}

pub fn check_setup(kind: CliKind, path: &str, directory: Option<&str>) -> Result<CliReadiness> {
    readiness::check(kind, path, directory)
}

// CLI · 실행 파일 경로 탐색
pub fn find(name: &str) -> Option<String> {
    #[cfg(target_os = "macos")]
    let path = environment::path();
    #[cfg(not(target_os = "macos"))]
    let path = std::env::var_os("PATH").unwrap_or_default();

    let found = find_in_path(name, &path);
    #[cfg(windows)]
    let found = found.or_else(|| find_in_path(name, &windows_user_path()?));

    found
        .or_else(|| fallback_path(name))
        .map(|path| path.to_string_lossy().into_owned())
}
// CLI · 절대 PATH에서 실행 파일 탐색
fn find_in_path(name: &str, path: &OsStr) -> Option<PathBuf> {
    // 상대 PATH 항목을 제외해 실행 위치에 따라 검색 대상이 바뀌는 일을 막는다.
    let absolute =
        std::env::join_paths(std::env::split_paths(path).filter(|entry| entry.is_absolute()))
            .ok()?;
    which::which_in_global(name, Some(absolute)).ok()?.next()
}
#[cfg(windows)]
// OS · 현재 사용자 PATH 조회
fn windows_user_path() -> Option<std::ffi::OsString> {
    use std::os::windows::ffi::OsStringExt;
    use windows::{
        core::{w, Owned},
        Win32::{
            Foundation::HANDLE,
            Security::{TOKEN_DUPLICATE, TOKEN_IMPERSONATE, TOKEN_QUERY},
            System::{
                Environment::ExpandEnvironmentStringsForUserW,
                Threading::{GetCurrentProcess, OpenProcessToken},
            },
        },
    };

    let mut token = HANDLE::default();
    let mut path = vec![0; 32_768];
    // The Windows APIs initialize the handle and write at most the supplied buffer length.
    unsafe {
        OpenProcessToken(
            GetCurrentProcess(),
            TOKEN_QUERY | TOKEN_DUPLICATE | TOKEN_IMPERSONATE,
            &mut token,
        )
        .ok()?;
        let token = Owned::new(token);
        ExpandEnvironmentStringsForUserW(Some(*token), w!("%PATH%"), &mut path).ok()?;
    }
    let end = path.iter().position(|&unit| unit == 0)?;
    Some(std::ffi::OsString::from_wide(&path[..end]))
}
// CLI · 플랫폼별 설치 위치 탐색
fn fallback_path(name: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    let suffixes = [".exe", ".cmd", ".bat"];
    #[cfg(not(windows))]
    let suffixes = [""];
    search_directories()
        .into_iter()
        .flat_map(|base| suffixes.map(|suffix| base.join(format!("{name}{suffix}"))))
        .find(|path| SecurityValidator::executable(&path.to_string_lossy()).is_ok())
}
// CLI · 사용자 설치 경로
fn search_directories() -> Vec<PathBuf> {
    let mut paths: Vec<_> = dirs::home_dir()
        .into_iter()
        .flat_map(|home| {
            [
                home.join(".local/bin"),
                home.join(".npm-global/bin"),
                home.join(".volta/bin"),
            ]
        })
        .collect();
    paths.extend(platform_directories());
    paths
}
#[cfg(windows)]
// CLI · OS별 설치 경로
fn platform_directories() -> Vec<PathBuf> {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .map(|path| path.join("npm"))
        .into_iter()
        .collect()
}
#[cfg(target_os = "macos")]
// CLI · OS별 설치 경로
fn platform_directories() -> Vec<PathBuf> {
    ["/opt/homebrew/bin", "/usr/local/bin"]
        .map(PathBuf::from)
        .to_vec()
}
#[cfg(not(any(windows, target_os = "macos")))]
// CLI · OS별 설치 경로
fn platform_directories() -> Vec<PathBuf> {
    Vec::new()
}
// 검증 · CLI 파일·이름
pub fn validate_identity(kind: CliKind, path: &str) -> Result<()> {
    SecurityValidator::executable(path)?;
    let stem = Path::new(path)
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    require(
        stem.eq_ignore_ascii_case(kind.name()),
        &format!("설치 폴더에서 {} 실행 파일을 선택하세요.", kind.name()),
    )
}
// CLI · 안전한 명령 구성
pub fn command(path: &str, arguments: &[String]) -> Result<Command> {
    command_with_path_arguments(path, arguments, &[])
}

fn command_with_path_arguments(
    path: &str,
    arguments: &[String],
    _paths: &[String],
) -> Result<Command> {
    SecurityValidator::executable(path)?;
    #[cfg(windows)]
    if crate::security::is_batch(path) {
        return batch_command(path, arguments, _paths);
    }
    let mut command = Command::new(path);
    command.args(arguments);
    #[cfg(target_os = "macos")]
    environment::configure(&mut command, Path::new(path))?;
    Ok(command)
}
#[cfg(windows)]
// OS · 검증된 batch 명령 구성
fn batch_command(path: &str, arguments: &[String], paths: &[String]) -> Result<Command> {
    use std::os::windows::process::CommandExt;
    require(
        !path.contains(['%', '!', '&', '|', '<', '>', '^', '"']),
        "파일 위치에 사용할 수 없는 문자가 있습니다. .exe로 끝나는 실행 파일을 선택하세요.",
    )?;
    validate_batch_arguments(arguments, paths)?;
    let quoted = arguments
        .iter()
        .map(|value| format!("\"{value}\""))
        .collect::<Vec<_>>()
        .join(" ");
    let mut command = crate::security::windows::system_command("cmd.exe")?;
    command
        .env("NoDefaultCurrentDirectoryInExePath", "1")
        .args(["/d", "/s", "/v:off", "/c"])
        .raw_arg(format!("\"\"{path}\" {quoted}\""));
    if let Some(node) = find("node") {
        prepend_search_directory(&mut command, Path::new(&node))?;
    }
    Ok(command)
}
#[cfg(windows)]
fn validate_batch_arguments(arguments: &[String], paths: &[String]) -> Result<()> {
    require(
        arguments.iter().all(|value| {
            value.chars().all(safe_argument)
                || paths.iter().any(|path| {
                    directory_argument(path) == *value && safe_batch_path_argument(value)
                })
        }),
        "경로에 이 CLI 실행 파일과 함께 사용할 수 없는 문자가 있습니다. 다른 폴더나 .exe 실행 파일을 선택하세요.",
    )
}

#[cfg(windows)]
fn safe_batch_path_argument(value: &str) -> bool {
    // The path is passed as one quoted argument to the Windows launcher.
    !value
        .chars()
        .any(|character| character.is_control() || "%!&|<>^\"".contains(character))
}

#[cfg(windows)]
// 검증 · 셸 인자 허용 문자
fn safe_argument(character: char) -> bool {
    character.is_ascii_alphanumeric() || " -_@/.=:".contains(character)
}
fn prepend_search_directory(command: &mut Command, executable: &Path) -> Result<()> {
    let inherited = std::env::var_os("PATH").unwrap_or_default();
    let configured = command
        .get_envs()
        .find(|(key, _)| *key == "PATH")
        .and_then(|(_, value)| value)
        .unwrap_or(&inherited);
    let paths = executable
        .parent()
        .into_iter()
        .map(Path::to_path_buf)
        .chain(std::env::split_paths(configured));
    let path = std::env::join_paths(paths).map_err(crate::storage::err)?;
    command.env("PATH", path);
    Ok(())
}

// CLI · 파일·버전 검사
pub fn inspect(kind: CliKind, path: String) -> CliInfo {
    let result = validate_identity(kind, &path).and_then(|_| version(&path));
    CliInfo {
        kind: kind.into(),
        custom: None,
        executable_path: path,
        available: result.is_ok(),
        managed_install: false,
        version: result.as_ref().ok().cloned(),
        validation_error: result.err(),
    }
}
// CLI · 설치 상태 병렬 조회
pub fn detect(root: &Path, settings: &Settings) -> Vec<CliInfo> {
    std::thread::scope(|scope| {
        let workers: Vec<_> = CliKind::ALL
            .into_iter()
            .map(|kind| scope.spawn(move || detect_one(kind, settings)))
            .collect();
        workers
            .into_iter()
            .zip(CliKind::ALL)
            .map(|(worker, kind)| {
                with_installation(
                    root,
                    worker.join().unwrap_or_else(|_| detection_failure(kind)),
                )
            })
            .chain(
                settings
                    .custom_clis
                    .iter()
                    .map(|(&id, cli)| inspect_custom(id, cli)),
            )
            .collect()
    })
}

pub fn inspect_custom(id: uuid::Uuid, cli: &CustomCli) -> CliInfo {
    let error = validate_custom(&cli.executable_path, &cli.options).err();
    CliInfo {
        kind: AgentId::Custom(id),
        custom: Some(cli.options.clone()),
        executable_path: cli.executable_path.clone(),
        available: error.is_none(),
        managed_install: false,
        version: None,
        validation_error: error,
    }
}

pub fn validate_target(target: &CliTarget) -> Result<()> {
    match target.agent.cli {
        AgentId::BuiltIn(kind) => validate_builtin_target(kind, target),
        AgentId::Custom(_) => {
            let options = target
                .agent
                .cli_options
                .as_ref()
                .ok_or("직접 연결한 CLI의 설정을 찾을 수 없습니다.")?;
            validate_custom(&target.agent.cli_path, options)
        }
    }
}

fn validate_builtin_target(kind: CliKind, target: &CliTarget) -> Result<()> {
    validate_identity(kind, &target.agent.cli_path)?;
    if kind == CliKind::Gemini {
        require(
            target
                .additional_directories
                .iter()
                .all(|path| !path.contains(',') && path.trim() == path),
            "Gemini CLI의 추가 작업 폴더 경로에는 쉼표나 앞뒤 공백을 사용할 수 없습니다.",
        )?;
    }
    #[cfg(windows)]
    if crate::security::is_batch(&target.agent.cli_path) {
        validate_batch_arguments(
            &plan(target, LaunchMode::Task).arguments,
            &target.additional_directories,
        )?;
    }
    Ok(())
}

fn validate_custom(path: &str, options: &CustomCliOptions) -> Result<()> {
    require(
        !options.name.trim().is_empty() && options.name.chars().count() <= 100,
        "에이전트 이름을 100자 이하로 입력해 주세요.",
    )?;
    require(
        options.arguments.len() <= 64
            && options.arguments.iter().map(String::len).sum::<usize>() <= 7000
            && options
                .arguments
                .iter()
                .all(|value| !value.contains(['\0', '\r', '\n'])),
        "실행 인수는 줄마다 하나씩, 64개 이하로 입력해 주세요.",
    )?;
    #[cfg(windows)]
    require(
        ["exe", "cmd", "bat"].iter().any(|extension| {
            Path::new(path)
                .extension()
                .is_some_and(|value| value.eq_ignore_ascii_case(extension))
        }),
        "Windows에서는 .exe, .cmd 또는 .bat 실행 파일을 선택해 주세요.",
    )?;
    let arguments = options
        .arguments
        .iter()
        .map(|argument| match argument.as_str() {
            integrations::mcp::CUSTOM_PLACEHOLDER => "mcp-config.json".to_owned(),
            _ => argument.clone(),
        })
        .collect::<Vec<_>>();
    command(path, &arguments).map(|_| ())
}

// CLI · 사용자 설정 우선 탐지
pub(crate) fn with_installation(root: &Path, mut info: CliInfo) -> CliInfo {
    if let AgentId::BuiltIn(kind) = info.kind {
        info.managed_install = install::present(root, kind);
    }
    info
}

pub(crate) fn detect_one(kind: CliKind, settings: &Settings) -> CliInfo {
    let path = if settings.disconnected_clis.contains(&kind) {
        String::new()
    } else {
        settings
            .custom_cli_paths
            .get(kind.name())
            .cloned()
            .or_else(|| find(kind.name()))
            .unwrap_or_default()
    };
    if path.is_empty() {
        return CliInfo::unavailable(kind.into());
    }
    inspect(kind, path)
}
// CLI · 탐지 실패 결과
fn detection_failure(kind: CliKind) -> CliInfo {
    CliInfo {
        validation_error: Some("CLI 에이전트 찾기가 중단됐습니다. 다시 찾아 주세요.".into()),
        ..CliInfo::unavailable(kind.into())
    }
}
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum LaunchMode {
    Plan,
    Task,
}

// CLI · 종류별 실행 인자 구성
fn plan(target: &CliTarget, mode: LaunchMode) -> LaunchPlan {
    let arguments = match target.agent.cli {
        AgentId::BuiltIn(CliKind::Codex) => codex_arguments(target, mode),
        AgentId::BuiltIn(CliKind::Claude) => claude_arguments(target, mode),
        AgentId::BuiltIn(CliKind::Gemini) => gemini_arguments(target, mode),
        AgentId::Custom(_) => target
            .agent
            .cli_options
            .as_ref()
            .map_or_else(Vec::new, |options| options.arguments.clone()),
    };
    LaunchPlan {
        executable: target.agent.cli_path.clone(),
        arguments,
        working_directory: target.working_directory.clone(),
    }
}

fn codex_arguments(target: &CliTarget, mode: LaunchMode) -> Vec<String> {
    let sandbox = match mode {
        LaunchMode::Plan => "read-only",
        LaunchMode::Task => "workspace-write",
    };
    let mut arguments = ["exec", "--skip-git-repo-check", "--sandbox", sandbox]
        .map(str::to_owned)
        .to_vec();
    if mode == LaunchMode::Task {
        arguments.extend(directory_options(
            "--add-dir",
            &target.additional_directories,
        ));
    }
    arguments.push("-".into());
    arguments
}

fn claude_arguments(target: &CliTarget, mode: LaunchMode) -> Vec<String> {
    let mut arguments = vec!["-p".into()];
    arguments.extend(approval_arguments(
        "--permission-mode",
        "plan",
        "acceptEdits",
        target.approve_edits,
        mode,
    ));
    if mode == LaunchMode::Plan {
        arguments.extend(["--tools", ""].map(str::to_owned));
    }
    if mode == LaunchMode::Task && !target.additional_directories.is_empty() {
        arguments.push("--add-dir".into());
        arguments.extend(
            target
                .additional_directories
                .iter()
                .map(|path| directory_argument(path)),
        );
    }
    arguments
}

fn gemini_arguments(target: &CliTarget, mode: LaunchMode) -> Vec<String> {
    let mut arguments = vec!["-p".into(), "Execute the task supplied on stdin".into()];
    arguments.extend(approval_arguments(
        "--approval-mode",
        // Gemini can advance from its headless plan mode to automatic implementation.
        "default",
        "auto_edit",
        target.approve_edits,
        mode,
    ));
    if mode == LaunchMode::Task {
        arguments.extend(directory_options(
            "--include-directories",
            &target.additional_directories,
        ));
    }
    arguments
}

fn approval_arguments(
    flag: &str,
    planning: &str,
    edit: &str,
    approve_edits: bool,
    mode: LaunchMode,
) -> Vec<String> {
    match (mode, approve_edits) {
        (LaunchMode::Plan, _) => vec![flag.into(), planning.into()],
        (LaunchMode::Task, true) => vec![flag.into(), edit.into()],
        _ => Vec::new(),
    }
}

fn directory_options<'a>(
    flag: &'a str,
    directories: &'a [String],
) -> impl Iterator<Item = String> + 'a {
    directories
        .iter()
        .flat_map(move |path| [flag.to_owned(), directory_argument(path)])
}

fn directory_argument(path: &str) -> String {
    // A trailing backslash can escape the closing quote in a Windows CLI shim.
    if cfg!(windows) && path.ends_with('\\') {
        return format!("{path}.");
    }
    path.into()
}

pub(crate) fn launch_command(
    target: &CliTarget,
    mode: LaunchMode,
    scratch: &Path,
) -> Result<(Command, Option<integrations::mcp::McpConfig>)> {
    let mut plan = plan(target, mode);
    let mut path_arguments = match target.agent.cli {
        AgentId::BuiltIn(_) => target.additional_directories.clone(),
        AgentId::Custom(_) => Vec::new(),
    };
    let mcp = integrations::mcp::prepare(target, mode, scratch)?;
    if let Some(config) = &mcp {
        config.configure_arguments(&mut plan.arguments, &mut path_arguments)?;
    }
    let mut command =
        command_with_path_arguments(&plan.executable, &plan.arguments, &path_arguments)?;
    command.current_dir(plan.working_directory);
    if let Some(config) = &mcp {
        config.configure_environment(&mut command);
    }
    if target.agent.cli == CliKind::Gemini.into() && target.trust_gemini_workspace {
        command.env("GEMINI_CLI_TRUST_WORKSPACE", "true");
    }
    Ok((command, mcp))
}

#[cfg(test)]
mod tests;
