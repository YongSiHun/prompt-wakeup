use super::{
    err,
    files::{open_optional, regular_metadata},
    Result,
};
use serde::Serialize;
use std::{
    io::{ErrorKind, Read, Seek, SeekFrom},
    path::Path,
    process::{Command, Stdio},
    time::UNIX_EPOCH,
};

const PREVIEW_BYTES: u64 = 256 * 1024;

#[derive(Serialize, Default)]
pub struct OutputPreview {
    revision: Option<String>,
    path: Option<String>,
    text: Option<String>,
    truncated: bool,
}

// I/O · 출력 변경 여부와 끝부분 조회
pub fn read_preview(path: &Path, known_revision: Option<&str>) -> Result<OutputPreview> {
    let Some((mut file, metadata)) = open_optional(path).map_err(err)? else {
        return Ok(OutputPreview {
            text: Some(String::new()),
            ..OutputPreview::default()
        });
    };
    let size = metadata.len();
    let revision = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|time| format!("{size}:{}", time.as_nanos()));
    let start = size.saturating_sub(PREVIEW_BYTES);
    let mut preview = OutputPreview {
        revision,
        path: Some(path.to_string_lossy().into_owned()),
        text: None,
        truncated: start > 0,
    };
    if preview.revision.is_none() || preview.revision.as_deref() != known_revision {
        file.seek(SeekFrom::Start(start)).map_err(err)?;
        let mut bytes = Vec::with_capacity((size - start) as usize);
        file.take(size - start)
            .read_to_end(&mut bytes)
            .map_err(err)?;
        preview.text = Some(preview_text(&bytes, preview.truncated));
    }
    Ok(preview)
}

// 검증 · 저장된 출력 파일의 접근 가능 여부
fn output_metadata(path: &Path) -> Result<Option<std::fs::Metadata>> {
    match regular_metadata(path) {
        Ok(metadata) => Ok(Some(metadata)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(err(error)),
    }
}

// 변환 · 잘린 UTF-8 문자의 경계 보정
fn preview_text(bytes: &[u8], truncated: bool) -> String {
    // Truncating by bytes can leave the preview starting in the middle of a character.
    let boundary = if truncated {
        bytes
            .iter()
            .position(|byte| byte & 0xc0 != 0x80)
            .unwrap_or(bytes.len())
    } else {
        0
    };
    String::from_utf8_lossy(&bytes[boundary..]).into_owned()
}

// OS · 검증된 출력을 시스템 뷰어로 열기
pub fn open(path: &Path, folder: bool) -> Result<()> {
    crate::security::require(
        output_metadata(path)?.is_some(),
        "저장된 결과 파일을 찾을 수 없습니다.",
    )?;
    let target = if folder {
        path.parent().ok_or("저장 폴더를 찾을 수 없습니다.")?
    } else {
        path
    };
    let mut child = viewer(target, folder)?
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(err)?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(windows)]
// OS · 출력 뷰어 실행 명령 구성
fn viewer(target: &Path, folder: bool) -> Result<Command> {
    use crate::security::windows::{explorer_command, system_command};
    use std::os::windows::process::CommandExt;
    let mut command = if folder {
        explorer_command()?
    } else {
        system_command("notepad.exe")?
    };
    command.arg(target).creation_flags(0x08000000);
    Ok(command)
}

#[cfg(target_os = "macos")]
// OS · 출력 뷰어 실행 명령 구성
fn viewer(target: &Path, folder: bool) -> Result<Command> {
    let mut command = Command::new("/usr/bin/open");
    if !folder {
        command.arg("-t");
    }
    command.arg(target);
    Ok(command)
}

#[cfg(not(any(windows, target_os = "macos")))]
// OS · 출력 뷰어 실행 명령 구성
fn viewer(target: &Path, _: bool) -> Result<Command> {
    let mut command = Command::new("xdg-open");
    command.arg(target);
    Ok(command)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    // 테스트 · 미리보기 크기와 유니코드 보존
    fn preview_is_bounded_and_preserves_original_unicode_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("large.output");
        let text = "한글".repeat(100_000);
        std::fs::write(&path, &text).unwrap();
        let preview = read_preview(&path, None).unwrap();
        assert!(preview.truncated);
        let text_preview = preview.text.unwrap();
        assert!(text_preview.len() <= PREVIEW_BYTES as usize);
        assert!(!text_preview.contains(char::REPLACEMENT_CHARACTER));
        assert_eq!(std::fs::read_to_string(&path).unwrap(), text);
    }

    #[test]
    // 테스트 · 수정되지 않은 출력의 중복 응답 방지
    fn unchanged_preview_omits_text_until_the_file_changes() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("small.output");
        assert!(read_preview(&path, None).unwrap().path.is_none());
        std::fs::write(&path, "한글\nstdout\nstderr").unwrap();
        let first = read_preview(&path, None).unwrap();
        assert_eq!(first.text.as_deref(), Some("한글\nstdout\nstderr"));
        assert!(read_preview(&path, first.revision.as_deref())
            .unwrap()
            .text
            .is_none());
        std::fs::write(&path, "추가 출력").unwrap();
        let last = read_preview(&path, first.revision.as_deref()).unwrap();
        assert_eq!(last.text.as_deref(), Some("추가 출력"));
    }

    #[test]
    // 테스트 · 잘못된 출력 경로 거부
    fn invalid_output_does_not_launch_the_viewer() {
        let directory = tempfile::tempdir().unwrap();
        let missing = directory.path().join("missing.output");
        assert!(open(&missing, false).is_err());
        assert!(open(&missing, true).is_err());
        assert!(read_preview(directory.path(), None).is_err());
    }

    #[cfg(unix)]
    #[test]
    // 테스트 · 출력 심볼릭 링크 거부
    fn output_does_not_follow_a_symlink() {
        let directory = tempfile::tempdir().unwrap();
        let link = directory.path().join("record.output");
        std::os::unix::fs::symlink(directory.path(), &link).unwrap();
        assert!(read_preview(&link, None).is_err());
    }

    #[test]
    // 테스트 · 공백을 포함한 출력 경로 처리
    fn output_path_is_passed_as_one_argument() {
        let path = Path::new("folder with spaces/record.output");
        let command = viewer(path, false).unwrap();
        assert_eq!(command.get_args().last().unwrap(), path.as_os_str());
    }

    #[cfg(windows)]
    #[test]
    // 테스트 · Windows 시스템 뷰어 사용
    fn output_uses_system_viewers() {
        let path = Path::new("C:/example/record.output");
        assert!(Path::new(viewer(path, false).unwrap().get_program()).ends_with("notepad.exe"));
        assert!(Path::new(viewer(path, true).unwrap().get_program()).ends_with("explorer.exe"));
    }
}
