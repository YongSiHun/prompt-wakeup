mod clipboard;
mod editor;
mod shell;

use super::{
    contains_prompt, err, require, title_matches, valid_path_text, wait_for, DesktopApp,
    InstalledApp, Key, Modifier, Result, Shortcut, DRAFT_ERROR, EDITOR_ERROR, PASTE_ERROR,
};
use ::windows::Win32::{
    Foundation::HWND as ComWindow,
    Storage::EnhancedStorage::PKEY_AppUserModel_ID,
    System::Com::StructuredStorage::{PropVariantClear, PropVariantToStringAlloc},
    UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow},
};
use clipboard::Pasteboard;
pub(crate) use shell::open_web_page;
use shell::Com;
pub(super) use shell::{installed, Target};
use std::{
    ffi::OsString,
    os::windows::ffi::OsStringExt,
    os::windows::io::{FromRawHandle, OwnedHandle},
    path::PathBuf,
};
use windows_sys::Win32::{
    Foundation::HWND,
    Storage::Packaging::Appx::GetApplicationUserModelId,
    System::{
        StationsAndDesktops::{
            CloseDesktop, GetUserObjectInformationW, OpenInputDesktop, DESKTOP_READOBJECTS,
            UOI_NAME,
        },
        Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION},
    },
    UI::{
        Input::KeyboardAndMouse::{
            GetAsyncKeyState, IsWindowEnabled, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD,
            KEYBDINPUT, KEYEVENTF_KEYUP, VK_CONTROL, VK_ESCAPE, VK_LWIN, VK_MENU, VK_RETURN,
            VK_RWIN, VK_SHIFT, VK_SPACE, VK_TAB,
        },
        WindowsAndMessaging::{
            EnumWindows, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, IsIconic,
            IsWindowVisible, SetForegroundWindow, ShowWindowAsync, SW_RESTORE,
        },
    },
};

const LOCKED_ERROR: &str = "화면 잠금을 풀어야 데스크톱 앱을 실행할 수 있습니다.";
const ACTIVATION_ERROR: &str =
    "Windows에서 대상 앱의 창을 활성화하지 못했습니다. 대상 앱의 창을 열어 두고 다시 실행하세요.";

pub(super) fn open(target: &Target) -> Result<()> {
    let _com = Com::enter()?;
    match find_window(target, "")? {
        Some(window) => activate_window(&window),
        None => target.open(),
    }
}

pub(super) fn check_setup(target: &Target, title: &str) -> Result<()> {
    require(interactive(), LOCKED_ERROR)?;
    let _com = Com::enter()?;
    let window = find_window(target, title)?;
    require(
        title.is_empty() || window.is_some(),
        "지정한 제목과 일치하는 창을 찾지 못했습니다. 대상 앱을 열고 창 제목을 확인하세요.",
    )
}

pub(super) fn activate_for_manual_run(target: &Target, title: &str) -> Result<()> {
    let _com = Com::enter()?;
    activate(target, title).map(|_| ())
}

pub(super) fn deliver(
    target: &Target,
    app: &DesktopApp,
    prompt: &str,
    prepare: Option<&Shortcut>,
    send: Option<&Shortcut>,
) -> Result<()> {
    let _com = Com::enter()?;
    let window = activate(target, &app.window_title)?;
    if let Some(shortcut) = prepare {
        window.press(shortcut)?;
    }
    let automation = editor::Automation::new()?;
    let (field, value) = wait_for(8, || {
        window
            .active()
            .then(|| automation.focused(window.hwnd))
            .flatten()
    })
    .ok_or(EDITOR_ERROR)?;
    require(contains_prompt(&value, ""), DRAFT_ERROR)?;
    paste(&window, &automation, &field, prompt)?;
    if let Some(shortcut) = send {
        require(
            automation.has_value(window.hwnd, &field, prompt),
            PASTE_ERROR,
        )?;
        window.press(shortcut)?;
    }
    Ok(())
}

fn paste(
    window: &Window,
    automation: &editor::Automation,
    field: &editor::Field,
    prompt: &str,
) -> Result<()> {
    let mut clipboard = Pasteboard::stage(prompt)?;
    let result = (|| {
        require(automation.has_value(window.hwnd, field, ""), DRAFT_ERROR)?;
        require(
            clipboard.still_owns(),
            "클립보드 내용이 바뀌어 실행을 중단했습니다.",
        )?;
        window.press(&Shortcut::paste())?;
        wait_for(3, || {
            (window.active() && automation.has_value(window.hwnd, field, prompt)).then_some(())
        })
        .ok_or_else(|| PASTE_ERROR.to_owned())
    })();
    let restored = clipboard.restore();
    result.and(restored)
}

fn activate(target: &Target, filter: &str) -> Result<Window> {
    require(interactive(), LOCKED_ERROR)?;
    let window = match find_window(target, filter)? {
        Some(window) => window,
        None => {
            target.open()?;
            wait_for(15, || find_window(target, filter).transpose())
                .ok_or("앱 창을 찾지 못했습니다. 앱을 열고 로그인 상태와 창 제목을 확인하세요.")??
        }
    };
    activate_window(&window)?;
    Ok(window)
}

fn activate_window(window: &Window) -> Result<()> {
    if unsafe { IsIconic(window.hwnd) } != 0 {
        unsafe { ShowWindowAsync(window.hwnd, SW_RESTORE) };
        wait_for(3, || (unsafe { IsIconic(window.hwnd) } == 0).then_some(()))
            .ok_or_else(activation_error)?;
    }
    if !window.active() {
        require(window_pid(window.hwnd) == window.pid, ACTIVATION_ERROR)?;
        unsafe { SetForegroundWindow(window.hwnd) };
    }
    wait_for(3, || window.active().then_some(())).ok_or_else(activation_error)
}

fn activation_error() -> String {
    if interactive() {
        ACTIVATION_ERROR.into()
    } else {
        LOCKED_ERROR.into()
    }
}

fn find_window(target: &Target, filter: &str) -> Result<Option<Window>> {
    let mut handles = Vec::<HWND>::new();
    unsafe {
        EnumWindows(
            Some(collect_window),
            (&mut handles as *mut Vec<HWND>) as isize,
        )
    };
    let mut windows = handles
        .into_iter()
        .filter(|&hwnd| title_matches(&window_title(hwnd), filter))
        .filter_map(|hwnd| Window::matching(hwnd, target));
    let first = windows.next();
    require(
        windows.next().is_none(),
        "앱 창이 여러 개 열려 있습니다. 사용할 창 하나만 남기거나 연결에서 창 제목을 지정하세요.",
    )?;
    Ok(first)
}

unsafe extern "system" fn collect_window(hwnd: HWND, data: isize) -> i32 {
    if unsafe { IsWindowVisible(hwnd) != 0 && IsWindowEnabled(hwnd) != 0 }
        && !window_title(hwnd).is_empty()
    {
        unsafe { &mut *(data as *mut Vec<HWND>) }.push(hwnd);
    }
    1
}

fn window_title(hwnd: HWND) -> String {
    let mut title = [0u16; 512];
    let len = unsafe { GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32) };
    String::from_utf16_lossy(&title[..len as usize])
}

struct Window {
    hwnd: HWND,
    pid: u32,
    _process: OwnedHandle,
}

impl Window {
    fn matching(hwnd: HWND, target: &Target) -> Option<Self> {
        let pid = window_pid(hwnd);
        let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if handle.is_null() {
            return None;
        }
        let process = unsafe { OwnedHandle::from_raw_handle(handle) };
        target_matches(target, hwnd, handle).then_some(Self {
            hwnd,
            pid,
            _process: process,
        })
    }

    fn active(&self) -> bool {
        (unsafe { GetForegroundWindow() == self.hwnd })
            && window_pid(self.hwnd) == self.pid
            && interactive()
    }

    fn press(&self, shortcut: &Shortcut) -> Result<()> {
        let mut keys = Vec::with_capacity(shortcut.modifiers.len() + 1);
        for modifier in &shortcut.modifiers {
            let key = match modifier {
                Modifier::Primary | Modifier::Control => VK_CONTROL,
                Modifier::Command => return Err("Windows에서는 Ctrl 단축키를 사용하세요.".into()),
                Modifier::Shift => VK_SHIFT,
                Modifier::Alt => VK_MENU,
            };
            if !keys.contains(&key) {
                keys.push(key);
            }
        }
        keys.push(virtual_key(shortcut.key));
        let mut events: Vec<_> = keys.iter().map(|&key| keyboard_event(key, false)).collect();
        events.extend(keys.into_iter().rev().map(|key| keyboard_event(key, true)));
        require(
            no_modifiers_held(),
            "키보드에서 손을 뗀 뒤 다시 실행하세요.",
        )?;
        self.active().then_some(()).ok_or_else(activation_error)?;
        let sent = unsafe {
            SendInput(
                events.len() as u32,
                events.as_ptr(),
                std::mem::size_of::<INPUT>() as i32,
            )
        };
        require(
            sent as usize == events.len(),
            "대상 창에 키를 보낼 수 없습니다. 대상 앱과 PromptWakeup을 같은 권한으로 실행하세요.",
        )
    }
}

fn target_matches(
    target: &Target,
    hwnd: HWND,
    handle: windows_sys::Win32::Foundation::HANDLE,
) -> bool {
    match target {
        Target::Executable(path) => image_matches(handle, path),
        Target::StartApp { id, executable } => {
            window_app_id(hwnd)
                .as_deref()
                .is_some_and(|value| id.eq_ignore_ascii_case(value))
                || process_app_id(handle)
                    .as_deref()
                    .is_some_and(|value| id.eq_ignore_ascii_case(value))
                || executable
                    .as_deref()
                    .is_some_and(|path| image_matches(handle, path))
        }
    }
}

fn window_app_id(hwnd: HWND) -> Option<String> {
    let properties: IPropertyStore =
        unsafe { SHGetPropertyStoreForWindow(ComWindow(hwnd)) }.ok()?;
    let mut value = unsafe { properties.GetValue(&PKEY_AppUserModel_ID) }.ok()?;
    let name = unsafe { PropVariantToStringAlloc(&value) }
        .ok()
        .and_then(shell::take_string);
    let _ = unsafe { PropVariantClear(&mut value) };
    name
}

fn process_app_id(handle: windows_sys::Win32::Foundation::HANDLE) -> Option<String> {
    let mut buffer = [0u16; 256];
    let mut size = buffer.len() as u32;
    let status = unsafe { GetApplicationUserModelId(handle, &mut size, buffer.as_mut_ptr()) };
    (status == 0 && size > 1 && size as usize <= buffer.len())
        .then(|| String::from_utf16_lossy(&buffer[..size as usize - 1]))
}

fn image_matches(
    handle: windows_sys::Win32::Foundation::HANDLE,
    expected: &std::path::Path,
) -> bool {
    process_image(handle).is_some_and(|path| {
        path.to_string_lossy()
            .eq_ignore_ascii_case(&expected.to_string_lossy())
    })
}

fn process_image(handle: windows_sys::Win32::Foundation::HANDLE) -> Option<PathBuf> {
    let mut buffer = vec![0u16; 32_768];
    let mut size = buffer.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut size) };
    if ok == 0 {
        return None;
    }
    PathBuf::from(OsString::from_wide(&buffer[..size as usize]))
        .canonicalize()
        .ok()
}

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    pid
}

fn interactive() -> bool {
    let desktop = unsafe { OpenInputDesktop(0, 0, DESKTOP_READOBJECTS) };
    if desktop.is_null() {
        return false;
    }
    let mut buffer = [0u16; 64];
    let mut bytes = 0;
    let ok = unsafe {
        let ok = GetUserObjectInformationW(
            desktop,
            UOI_NAME,
            buffer.as_mut_ptr().cast(),
            std::mem::size_of_val(&buffer) as u32,
            &mut bytes,
        );
        CloseDesktop(desktop);
        ok != 0
    };
    ok && buffer.starts_with(&"Default\0".encode_utf16().collect::<Vec<_>>())
}

fn no_modifiers_held() -> bool {
    [VK_CONTROL, VK_SHIFT, VK_MENU, VK_LWIN, VK_RWIN]
        .into_iter()
        .all(|key| unsafe { GetAsyncKeyState(i32::from(key)) } >= 0)
}

fn virtual_key(key: Key) -> u16 {
    match key {
        Key::Letter(value) | Key::Digit(value) => u16::from(value),
        Key::Enter => VK_RETURN,
        Key::Tab => VK_TAB,
        Key::Space => VK_SPACE,
        Key::Escape => VK_ESCAPE,
    }
}

fn keyboard_event(key: u16, up: bool) -> INPUT {
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: key,
                dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                ..Default::default()
            },
        },
    }
}
