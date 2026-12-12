#[cfg(windows)]
// OS · 프로세스 핸들의 종료 신호 확인
pub fn alive(pid: u32) -> bool {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, GetLastError, ERROR_INVALID_PARAMETER, WAIT_OBJECT_0},
        Storage::FileSystem::SYNCHRONIZE,
        System::Threading::{OpenProcess, WaitForSingleObject},
    };
    // 접근할 수 없는 프로세스는 추적을 계속한다.
    unsafe {
        let process = OpenProcess(SYNCHRONIZE, 0, pid);
        if process.is_null() {
            return GetLastError() != ERROR_INVALID_PARAMETER;
        }
        let status = WaitForSingleObject(process, 0);
        CloseHandle(process);
        status != WAIT_OBJECT_0
    }
}

#[cfg(unix)]
// OS · 시스템 호출로 프로세스 생존 확인
pub fn alive(pid: u32) -> bool {
    let Ok(pid) = libc::pid_t::try_from(pid) else {
        return false;
    };
    if pid == 0 {
        return false;
    }
    // 시그널 번호 0은 프로세스 존재와 권한만 검사한다.
    let result = unsafe { libc::kill(pid, 0) };
    result == 0 || std::io::Error::last_os_error().raw_os_error() != Some(libc::ESRCH)
}
