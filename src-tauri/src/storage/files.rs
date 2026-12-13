use std::{
    fs::{self, File, Metadata, OpenOptions},
    io::{self, ErrorKind},
    path::Path,
};

// I/O · 파일 부재와 접근 오류 구분
pub(super) fn open_optional(path: &Path) -> io::Result<Option<(File, Metadata)>> {
    match open_regular(path) {
        Ok(opened) => Ok(Some(opened)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

// 보안 · 검증된 일반 파일 핸들 열기
pub(crate) fn open_regular(path: &Path) -> io::Result<(File, Metadata)> {
    regular_metadata(path)?;
    let mut options = OpenOptions::new();
    options.read(true);
    no_follow(&mut options);
    let file = options.open(path)?;
    let metadata = checked_file(file.metadata()?)?;
    Ok((file, metadata))
}

// 보안 · 일반 파일 경로 확인
pub(super) fn regular_metadata(path: &Path) -> io::Result<Metadata> {
    checked_file(fs::symlink_metadata(path)?)
}

// 보안 · 링크 없는 경로의 속성 조회
pub(super) fn plain_metadata(path: &Path) -> io::Result<Metadata> {
    let metadata = fs::symlink_metadata(path)?;
    if is_link(&metadata) {
        return Err(io::Error::new(
            ErrorKind::PermissionDenied,
            "데이터 경로에 링크를 사용할 수 없습니다.",
        ));
    }
    Ok(metadata)
}

// 보안 · 링크와 특수 파일 거부
fn checked_file(metadata: Metadata) -> io::Result<Metadata> {
    if !metadata.is_file() || is_link(&metadata) {
        return Err(io::Error::new(
            ErrorKind::PermissionDenied,
            "데이터 경로가 일반 파일이 아닙니다.",
        ));
    }
    Ok(metadata)
}

#[cfg(unix)]
// 보안 · 심볼릭 링크 식별
fn is_link(metadata: &Metadata) -> bool {
    metadata.file_type().is_symlink()
}

#[cfg(windows)]
// 보안 · Windows 재분석 지점 식별
fn is_link(metadata: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
    metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(unix)]
// OS · 링크 추적과 특수 파일 대기 방지
fn no_follow(options: &mut OpenOptions) {
    use std::os::unix::fs::OpenOptionsExt;
    options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
}

#[cfg(windows)]
// OS · 링크 대상 대신 재분석 지점 열기
fn no_follow(options: &mut OpenOptions) {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT;
    options.custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
}
