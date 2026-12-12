#[cfg(windows)]
pub(crate) mod windows;

#[cfg(unix)]
use crate::storage::err;
use crate::{models::ScheduleInput, storage::Result};
use chrono::{LocalResult, NaiveDateTime, TimeZone, Utc};
use std::path::{Path, PathBuf};

pub struct SecurityValidator;
impl SecurityValidator {
    // 검증 · 절대 경로·실행 권한
    pub fn executable(path: &str) -> Result<PathBuf> {
        require(
            !path.contains(['\0', '\n', '\r']),
            "실행 경로에 제어 문자를 사용할 수 없습니다.",
        )?;
        let path = Path::new(path);
        require(
            path.is_absolute() && path.is_file(),
            "실행 파일을 찾을 수 없습니다. 다시 찾거나 직접 선택하세요.",
        )?;
        executable_permission(path)?;
        Ok(path.to_path_buf())
    }
    // 검증 · 예약 입력
    pub fn input(input: &ScheduleInput, future: bool) -> Result<()> {
        validate_content(input)?;
        validate_directory(input)?;
        crate::ai_cli::validate_identity(input.cli, &input.cli_path)?;
        require(
            !future || input.scheduled_at > Utc::now(),
            "현재 시각보다 이후로 예약하세요.",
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
    require(!input.prompt.trim().is_empty(), "프롬프트를 작성하세요.")?;
    require(
        !input.prompt.contains('\0'),
        "프롬프트에 사용할 수 없는 문자가 있습니다.",
    )?;
    require(
        input.prompt.len() <= 1_000_000,
        "프롬프트 크기를 1MB 이하로 줄여 주세요.",
    )
}
// 검증 · 작업 폴더
fn validate_directory(input: &ScheduleInput) -> Result<()> {
    let path = Path::new(&input.working_directory);
    require(
        path.is_absolute() && path.is_dir(),
        "작업 폴더를 찾을 수 없습니다. 폴더를 다시 선택하세요.",
    )?;
    validate_batch_directory(input)
}
#[cfg(windows)]
// OS · batch UNC 경로 차단
fn validate_batch_directory(input: &ScheduleInput) -> Result<()> {
    let unc =
        input.working_directory.starts_with("\\\\") || input.working_directory.starts_with("//");
    require(
        !(is_batch(&input.cli_path) && unc),
        "Windows 명령 스크립트(.cmd, .bat)로 실행하려면 로컬 작업 폴더를 선택하세요.",
    )
}
#[cfg(not(windows))]
// OS · batch UNC 경로 차단
fn validate_batch_directory(_: &ScheduleInput) -> Result<()> {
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
        .map_err(|_| "시스템 시간대를 확인할 수 없습니다.")?;
    let local = NaiveDateTime::parse_from_str(&input.local_time, "%Y-%m-%dT%H:%M:%S")
        .map_err(|_| "날짜와 시간을 초 단위까지 입력하세요.")?;
    match timezone.from_local_datetime(&local) {
        LocalResult::Single(time) => require(
            time.with_timezone(&Utc) == input.scheduled_at,
            "시스템 시간대가 바뀌었습니다. 날짜와 시간을 다시 선택하세요.",
        ),
        LocalResult::Ambiguous(_, _) => {
            Err("시계가 뒤로 조정되어 두 번 나타나는 시각입니다. 다른 시각을 선택하세요.".into())
        }
        LocalResult::None => {
            Err("시계가 앞으로 조정되어 건너뛰는 시각입니다. 다른 시각을 선택하세요.".into())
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
