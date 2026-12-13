#[cfg(any(windows, target_os = "macos"))]
use crate::storage::err;
use crate::storage::Result;
use std::path::Path;
#[cfg(any(windows, target_os = "macos"))]
use std::sync::Mutex;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

#[cfg(any(windows, target_os = "macos"))]
static PATH_UPDATE: Mutex<()> = Mutex::new(());

pub(crate) fn register(executable: &Path) -> Result<()> {
    #[cfg(any(windows, target_os = "macos"))]
    {
        let _update = PATH_UPDATE.lock().map_err(err)?;
        #[cfg(windows)]
        let result = windows::register(executable);
        #[cfg(target_os = "macos")]
        let result = macos::register(executable);
        result.map_err(|error| {
            format!("CLI를 설치했습니다. 사용자 PATH를 등록할 수 없습니다. {error}")
        })
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = executable;
        Ok(())
    }
}

pub(crate) fn unregister(executable: &Path) -> Result<()> {
    #[cfg(windows)]
    {
        let _update = PATH_UPDATE.lock().map_err(err)?;
        windows::unregister(executable).map_err(|error| {
            format!("CLI를 제거했습니다. 사용자 PATH에서 설치 경로를 지울 수 없습니다. {error}")
        })
    }
    #[cfg(not(windows))]
    {
        // macOS startup files add the path only while its executable exists.
        let _ = executable;
        Ok(())
    }
}
