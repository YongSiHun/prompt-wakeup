#[cfg(windows)]
pub(crate) mod windows;

#[cfg(unix)]
use crate::storage::err;
use crate::{
    models::{ScheduleInput, ScheduleTarget},
    storage::Result,
};
use chrono::{LocalResult, NaiveDateTime, TimeZone, Utc};
use std::path::{Path, PathBuf};

pub struct SecurityValidator;
impl SecurityValidator {
    // 검증 · 절대 경로·실행 권한
    pub fn executable(path: &str) -> Result<PathBuf> {
        require(
            !path.contains(['\0', '\n', '\r']),
            "파일 위치에 사용할 수 없는 문자가 있습니다. 파일을 다시 선택하세요.",
        )?;
        let path = Path::new(path);
        require(
            path.is_absolute() && path.is_file(),
            "실행 파일을 찾을 수 없습니다. 설치한 AI 에이전트의 파일을 다시 선택하세요.",
        )?;
        executable_permission(path)?;
        Ok(path.to_path_buf())
    }
    // 검증 · 예약 입력
    pub fn input(input: &ScheduleInput, future: bool) -> Result<()> {
        validate_content(input)?;
        match &input.target {
            ScheduleTarget::Cli {
                cli,
                cli_path,
                working_directory,
            } => {
                validate_directory(working_directory, cli_path)?;
                crate::ai_cli::validate_identity(*cli, cli_path)?;
            }
            ScheduleTarget::Desktop { desktop } => crate::desktop_app::validate(&desktop.app)?,
        }
        require(
            !future || input.scheduled_at > Utc::now(),
            "지금보다 늦은 시간으로 예약하세요.",
        )?;
        validate_time(input)
    }
}

// 검증 · 조건·오류 변환
pub fn require(valid: bool, message: &str) -> Result<()> {
    valid.then_some(()).ok_or_else(|| message.to_owned())
}
// 검증 · 이름·프롬프트 범위
fn validate_content(input: &ScheduleInput) -> Result<()> {
    let name = input.name.trim();
    require(!name.is_empty(), "작업 이름을 입력하세요.")?;
    require(name.len() <= 300, "작업 이름이 너무 깁니다.")?;
    require(
        !input.prompt.trim().is_empty(),
        "AI에게 맡길 일을 적으세요.",
    )?;
    require(
        !input.prompt.contains('\0'),
        "요청 내용에 사용할 수 없는 문자가 있습니다.",
    )?;
    require(
        input.prompt.len() <= 1_000_000,
        "요청 내용이 너무 깁니다. 내용을 줄여 주세요.",
    )
}
// 검증 · 작업 폴더
pub(crate) fn validate_directory(directory: &str, cli_path: &str) -> Result<()> {
    let path = Path::new(directory);
    require(
        path.is_absolute() && path.is_dir(),
        "작업 폴더를 찾을 수 없습니다. 폴더를 다시 선택하세요.",
    )?;
    validate_batch_directory(directory, cli_path)
}
#[cfg(windows)]
// OS · batch UNC 경로 차단
fn validate_batch_directory(directory: &str, cli_path: &str) -> Result<()> {
    let unc = directory.starts_with("\\\\") || directory.starts_with("//");
    require(
        !(is_batch(cli_path) && unc),
        "이 AI 에이전트를 사용하려면 이 컴퓨터에 있는 작업 폴더를 선택하세요.",
    )
}
#[cfg(not(windows))]
// OS · batch UNC 경로 차단
fn validate_batch_directory(_: &str, _: &str) -> Result<()> {
    Ok(())
}
#[cfg(unix)]
// OS · 실행 권한 확인
fn executable_permission(path: &Path) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    require(
        path.metadata().map_err(err)?.permissions().mode() & 0o111 != 0,
        "실행 권한이 없습니다.",
    )
}
#[cfg(not(unix))]
// OS · 실행 권한 확인
fn executable_permission(_: &Path) -> Result<()> {
    Ok(())
}
// 검증 · 시간대·DST·UTC 일치
fn validate_time(input: &ScheduleInput) -> Result<()> {
    let timezone: chrono_tz::Tz = input
        .timezone
        .parse()
        .map_err(|_| "기기의 시간 설정을 확인하세요.")?;
    let local = NaiveDateTime::parse_from_str(&input.local_time, "%Y-%m-%dT%H:%M:%S")
        .map_err(|_| "날짜와 시간을 초 단위까지 입력하세요.")?;
    match timezone.from_local_datetime(&local) {
        LocalResult::Single(time) => require(
            time.with_timezone(&Utc) == input.scheduled_at,
            "기기의 시간대가 바뀌었습니다. 날짜와 시간을 다시 선택하세요.",
        ),
        LocalResult::Ambiguous(_, _) => {
            Err("시계가 뒤로 바뀌어 이 시간이 두 번 나타납니다. 다른 시간을 선택하세요.".into())
        }
        LocalResult::None => {
            Err("시계가 앞으로 바뀌며 건너뛰는 시간입니다. 다른 시간을 선택하세요.".into())
        }
    }
}
// 검증 · batch 확장자
pub fn is_batch(path: &str) -> bool {
    let extension = Path::new(path)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    ["cmd", "bat"]
        .iter()
        .any(|candidate| extension.eq_ignore_ascii_case(candidate))
}

#[cfg(test)]
mod tests;
