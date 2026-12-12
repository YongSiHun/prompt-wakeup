use crate::storage::{err, Result};
use std::{ffi::OsString, os::windows::ffi::OsStringExt, path::PathBuf, process::Command};
use windows_sys::Win32::System::SystemInformation::{
    GetSystemDirectoryW, GetSystemWindowsDirectoryW,
};

// OS · 시스템 폴더의 명령 경로 구성
pub fn system_command(program: &str) -> Result<Command> {
    let directory = windows_directory(GetSystemDirectoryW)?;
    Ok(Command::new(directory.join(program)))
}

// OS · Windows 탐색기의 절대 경로
pub fn explorer_command() -> Result<Command> {
    let directory = windows_directory(GetSystemWindowsDirectoryW)?;
    Ok(Command::new(directory.join("explorer.exe")))
}

// OS · Windows API에서 시스템 폴더 조회
fn windows_directory(get: unsafe extern "system" fn(*mut u16, u32) -> u32) -> Result<PathBuf> {
    let mut buffer = [0; 260];
    // The Windows API writes at most the supplied number of UTF-16 code units.
    let length = unsafe { get(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if length == 0 {
        return Err(err(std::io::Error::last_os_error()));
    }
    if length >= buffer.len() {
        return Err("Windows 시스템 폴더 경로가 너무 깁니다.".into());
    }
    Ok(PathBuf::from(OsString::from_wide(&buffer[..length])))
}
