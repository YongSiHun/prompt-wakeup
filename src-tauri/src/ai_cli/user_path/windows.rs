use crate::{
    security::require,
    storage::{err, Result},
};
use ::windows::{
    core::w,
    Win32::{
        Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS, LPARAM, WPARAM},
        System::Registry::{
            RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, REG_VALUE_TYPE, RRF_NOEXPAND,
            RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ,
        },
        UI::WindowsAndMessaging::{
            SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE,
        },
    },
};
use std::{
    env,
    ffi::{OsStr, OsString},
    io,
    mem::size_of_val,
    os::windows::ffi::{OsStrExt, OsStringExt},
    path::Path,
};

const PATH_LIMIT: usize = 32_767;

pub(super) fn register(executable: &Path) -> Result<()> {
    let directory = executable
        .parent()
        .ok_or("CLI 설치 폴더를 찾을 수 없습니다.")?;
    if crate::ai_cli::windows_user_path().is_some_and(|path| contains_directory(&path, directory)) {
        return Ok(());
    }
    let (current, value_type) = read_path()?;
    if let Some(updated) = append_directory(&current, directory)? {
        write_path(&updated, value_type)?;
    }
    Ok(())
}

pub(super) fn unregister(executable: &Path) -> Result<()> {
    let directory = executable
        .parent()
        .ok_or("CLI 설치 폴더를 찾을 수 없습니다.")?;
    let (current, value_type) = read_path()?;
    if let Some(updated) = remove_directory(&current, directory) {
        write_path(&updated, value_type)?;
    }
    Ok(())
}

fn append_directory(path: &OsStr, directory: &Path) -> Result<Option<OsString>> {
    if contains_directory(path, directory) {
        return Ok(None);
    }
    let mut updated = path.to_os_string();
    if !updated.is_empty() {
        updated.push(";");
    }
    updated.push(env::join_paths([directory]).map_err(err)?);
    require(
        contains_directory(&updated, directory),
        "기존 사용자 PATH의 경로 구분 문자를 확인하세요.",
    )?;
    Ok(Some(updated))
}

fn remove_directory(path: &OsStr, directory: &Path) -> Option<OsString> {
    // Retain the spelling and quoting of every other entry.
    let raw: Vec<_> = path.encode_wide().collect();
    let separator = u16::from(b';');
    let mut quoted = false;
    let entries: Vec<_> = raw
        .split(|&unit| {
            quoted ^= unit == u16::from(b'"');
            unit == separator && !quoted
        })
        .filter(|entry| !contains_directory(&OsString::from_wide(entry), directory))
        .collect();
    let updated = entries.join(&separator);
    (updated != raw).then(|| OsString::from_wide(&updated))
}

fn contains_directory(path: &OsStr, directory: &Path) -> bool {
    env::split_paths(path).any(|entry| same_directory(&entry, directory))
}

fn same_directory(left: &Path, right: &Path) -> bool {
    let left = left.to_string_lossy().replace('/', "\\");
    let right = right.to_string_lossy().replace('/', "\\");
    left.trim_end_matches('\\')
        .eq_ignore_ascii_case(right.trim_end_matches('\\'))
}

fn read_path() -> Result<(OsString, REG_VALUE_TYPE)> {
    let mut data = vec![0u16; PATH_LIMIT + 1];
    let mut size = size_of_val(data.as_slice()) as u32;
    let mut value_type = REG_SZ;
    // Read the unexpanded value so entries such as %USERPROFILE% stay intact.
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Environment"),
            w!("Path"),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ | RRF_NOEXPAND,
            Some(&mut value_type),
            Some(data.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    match status {
        ERROR_FILE_NOT_FOUND => Ok((OsString::new(), REG_SZ)),
        ERROR_SUCCESS => {
            let end = data
                .iter()
                .position(|&unit| unit == 0)
                .ok_or("사용자 PATH를 읽을 수 없습니다.")?;
            Ok((OsString::from_wide(&data[..end]), value_type))
        }
        error => Err(err(io::Error::from_raw_os_error(error.0 as i32))),
    }
}

fn write_path(path: &OsStr, value_type: REG_VALUE_TYPE) -> Result<()> {
    let data: Vec<_> = path.encode_wide().chain([0]).collect();
    require(data.len() <= PATH_LIMIT + 1, "사용자 PATH가 너무 깁니다.")?;
    // The registry API reads only the supplied, null-terminated UTF-16 buffer.
    let status = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            w!("Environment"),
            w!("Path"),
            value_type.0,
            Some(data.as_ptr().cast()),
            size_of_val(data.as_slice()) as u32,
        )
    };
    if status != ERROR_SUCCESS {
        return Err(err(io::Error::from_raw_os_error(status.0 as i32)));
    }
    // Explorer uses this notification to pick up the change for new processes.
    unsafe {
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(w!("Environment").as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            200,
            None,
        )
    };
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_user_path_and_deduplicates_managed_directories() {
        let original =
            OsStr::new(r#"%USERPROFILE%\bin;"C:\tools;extras";"C:\Program Files\Tools""#);
        let agent = Path::new(r"C:\Users\Test User\AppData\PromptWakeup\clis\codex");
        let updated = append_directory(original, agent).unwrap().unwrap();

        assert_eq!(
            updated,
            r#"%USERPROFILE%\bin;"C:\tools;extras";"C:\Program Files\Tools";C:\Users\Test User\AppData\PromptWakeup\clis\codex"#
        );
        assert_eq!(
            append_directory(
                &updated,
                Path::new("c:/users/test user/appdata/promptwakeup/clis/codex/")
            )
            .unwrap(),
            None
        );
        assert_eq!(
            (
                remove_directory(&updated, agent),
                remove_directory(original, agent)
            ),
            (Some(original.to_os_string()), None)
        );
        let second = Path::new(r"C:\Agents\claude");
        let both = append_directory(&updated, second).unwrap().unwrap();
        assert_eq!(
            remove_directory(&both, agent),
            append_directory(original, second).unwrap()
        );
    }
}
