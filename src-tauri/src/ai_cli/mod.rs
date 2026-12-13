#[cfg(target_os = "macos")]
mod environment;
mod install;
mod login;
mod readiness;
mod version;
use crate::{
    models::*,
    security::{require, SecurityValidator},
    storage::Result,
};
pub(crate) use install::{lock as lock_installation, prefix as installation_prefix, uninstall};
pub use login::open_login;
pub use readiness::CliReadiness;
use std::{
    path::{Path, PathBuf},
    process::Command,
};
pub use version::version;

pub fn install_cli(root: &Path, kind: CliKind) -> Result<CliInfo> {
    install::install(root, kind).map(|info| with_installation(root, info))
}

pub fn check_setup(kind: CliKind, path: &str, directory: Option<&str>) -> Result<CliReadiness> {
    readiness::check(kind, path, directory)
}

// CLI · 실행 파일 경로 탐색
pub fn find(name: &str) -> Option<String> {
    find_in_path(name)
        .ok()
        .or_else(|| fallback_path(name))
        .map(|path| path.to_string_lossy().into_owned())
}
// CLI · 절대 PATH에서 실행 파일 탐색
fn find_in_path(name: &str) -> std::result::Result<PathBuf, which::Error> {
    #[cfg(target_os = "macos")]
    let path = environment::path().clone();
    #[cfg(not(target_os = "macos"))]
    let path = std::env::var_os("PATH").unwrap_or_default();

    // 상대 PATH 항목을 제외해 실행 위치에 따라 검색 대상이 바뀌는 일을 막는다.
    let absolute =
        std::env::join_paths(std::env::split_paths(&path).filter(|entry| entry.is_absolute()))
            .map_err(|_| which::Error::CannotFindBinaryPath)?;
    which::which_in_global(name, Some(absolute))?
        .next()
        .ok_or(which::Error::CannotFindBinaryPath)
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
    SecurityValidator::executable(path)?;
    #[cfg(windows)]
    if crate::security::is_batch(path) {
        return batch_command(path, arguments);
    }
    let mut command = Command::new(path);
    command.args(arguments);
    #[cfg(target_os = "macos")]
    environment::configure(&mut command, Path::new(path))?;
    Ok(command)
}
#[cfg(windows)]
// OS · 검증된 batch 명령 구성
fn batch_command(path: &str, arguments: &[String]) -> Result<Command> {
    use std::os::windows::process::CommandExt;
    require(
        !path.contains(['%', '!', '&', '|', '<', '>', '^', '"']),
        "파일 위치에 사용할 수 없는 문자가 있습니다. .exe로 끝나는 실행 파일을 선택하세요.",
    )?;
    require(
        arguments
            .iter()
            .all(|value| value.chars().all(safe_argument)),
        "이 파일로 작업을 시작할 수 없습니다. 다른 실행 파일을 선택하세요.",
    )?;
    let quoted = arguments
        .iter()
        .map(|value| format!("\"{value}\""))
        .collect::<Vec<_>>()
        .join(" ");
    let mut command = crate::security::windows::system_command("cmd.exe")?;
    command
        .env("NoDefaultCurrentDirectoryInExePath", "1")
        .args(["/d", "/s", "/c"])
        .raw_arg(format!("\"\"{path}\" {quoted}\""));
    if let Some(node) = find("node") {
        prepend_search_directory(&mut command, Path::new(&node))?;
    }
    Ok(command)
}
#[cfg(windows)]
// 검증 · 셸 인자 허용 문자
fn safe_argument(character: char) -> bool {
    character.is_ascii_alphanumeric() || " -_@/".contains(character)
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
        kind,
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
            .collect()
    })
}
// CLI · 사용자 설정 우선 탐지
pub(crate) fn with_installation(root: &Path, mut info: CliInfo) -> CliInfo {
    info.managed_install = install::present(root, info.kind);
    info
}

pub(crate) fn detect_one(kind: CliKind, settings: &Settings) -> CliInfo {
    let path = settings
        .custom_cli_paths
        .get(kind.name())
        .cloned()
        .or_else(|| find(kind.name()))
        .unwrap_or_default();
    if path.is_empty() {
        return CliInfo {
            kind,
            executable_path: path,
            available: false,
            managed_install: false,
            version: None,
            validation_error: None,
        };
    }
    inspect(kind, path)
}
// CLI · 탐지 실패 결과
fn detection_failure(kind: CliKind) -> CliInfo {
    CliInfo {
        kind,
        executable_path: String::new(),
        available: false,
        managed_install: false,
        version: None,
        validation_error: Some("CLI 에이전트 찾기가 중단됐습니다. 다시 찾아 주세요.".into()),
    }
}
// CLI · 종류별 실행 인자 구성
pub fn plan(cli: CliKind, path: &str, directory: &str) -> LaunchPlan {
    let arguments = match cli {
        CliKind::Codex => vec!["exec".into(), "-".into()],
        CliKind::Claude => vec!["-p".into()],
        CliKind::Gemini => vec!["-p".into(), "Execute the task supplied on stdin".into()],
    };
    LaunchPlan {
        executable: path.to_owned(),
        arguments,
        working_directory: directory.to_owned(),
    }
}

#[cfg(test)]
mod tests;
