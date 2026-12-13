#[cfg(target_os = "macos")]
mod macos;
#[cfg(test)]
mod tests;
#[cfg(not(any(windows, target_os = "macos")))]
mod unsupported;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
use self::macos as platform;
#[cfg(not(any(windows, target_os = "macos")))]
use self::unsupported as platform;
#[cfg(windows)]
use self::windows as platform;
#[cfg(windows)]
pub(crate) use platform::open_web_page;

use crate::{
    models::DesktopApp,
    security::require,
    storage::{err, Result},
};
use serde::Serialize;
use std::{
    collections::HashSet,
    fs::{File, OpenOptions},
    path::Path,
    thread,
    time::{Duration, Instant},
};

pub(crate) const INSTALLED_PREFIX: &str = "installed:";

#[derive(Serialize)]
pub struct InstalledApp {
    pub name: String,
    pub path: String,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Modifier {
    Primary,
    Control,
    Command,
    Shift,
    Alt,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Key {
    Letter(u8),
    Digit(u8),
    Enter,
    Tab,
    Space,
    Escape,
}

struct Shortcut {
    modifiers: Vec<Modifier>,
    key: Key,
}

impl Shortcut {
    fn parse(value: &str) -> Result<Option<Self>> {
        if value.trim().is_empty() {
            return Ok(None);
        }
        let parts: Vec<_> = value.split('+').map(str::trim).collect();
        let (last, modifiers) = parts.split_last().ok_or(SHORTCUT_ERROR)?;
        let mut modifiers: Vec<_> = modifiers
            .iter()
            .map(|part| parse_modifier(part))
            .collect::<Result<_>>()?;
        modifiers.sort_unstable_by_key(|modifier| *modifier as u8);
        require(
            value.len() <= 80 && modifiers.windows(2).all(|pair| pair[0] != pair[1]),
            SHORTCUT_ERROR,
        )?;
        let key = parse_key(last)?;
        Ok(Some(Self { modifiers, key }))
    }

    fn paste() -> Self {
        Self {
            modifiers: vec![Modifier::Primary],
            key: Key::Letter(b'V'),
        }
    }
}

const SHORTCUT_ERROR: &str = "단축키는 Ctrl+N, Cmd+N, Enter와 같이 입력하세요.";
#[cfg(target_os = "macos")]
const FOCUS_ERROR: &str =
    "대상 앱의 창을 활성화할 수 없습니다. 화면 잠금을 풀고 앱 창을 열어 주세요.";
const EDITOR_ERROR: &str = "입력란을 찾지 못했습니다. 대상 앱에 로그인한 다음 대화나 작업 화면에서 입력란을 선택해 주세요.";
const DRAFT_ERROR: &str =
    "대상 앱의 입력란에 작성 중인 내용이 있습니다. 빈 입력란을 선택해 주세요.";
const PASTE_ERROR: &str = "대상 앱에서 요청 내용을 확인하지 못했습니다. 입력란을 확인해 주세요.";

fn parse_modifier(value: &str) -> Result<Modifier> {
    match value.to_ascii_lowercase().as_str() {
        "cmdorctrl" => Ok(Modifier::Primary),
        "ctrl" | "control" => Ok(Modifier::Control),
        "cmd" | "command" if cfg!(target_os = "macos") => Ok(Modifier::Command),
        "shift" => Ok(Modifier::Shift),
        "alt" | "option" => Ok(Modifier::Alt),
        _ => Err(SHORTCUT_ERROR.into()),
    }
}

fn parse_key(value: &str) -> Result<Key> {
    match value.to_ascii_uppercase().as_bytes() {
        [letter @ b'A'..=b'Z'] => Ok(Key::Letter(*letter)),
        [digit @ b'0'..=b'9'] => Ok(Key::Digit(*digit)),
        b"ENTER" | b"RETURN" => Ok(Key::Enter),
        b"TAB" => Ok(Key::Tab),
        b"SPACE" => Ok(Key::Space),
        b"ESC" | b"ESCAPE" => Ok(Key::Escape),
        _ => Err(SHORTCUT_ERROR.into()),
    }
}

pub fn installed() -> Result<Vec<InstalledApp>> {
    let mut apps = platform::installed()?;
    apps.sort_by_cached_key(|app| app.name.to_lowercase());
    let mut paths = HashSet::new();
    apps.retain(|app| paths.insert(app.path.clone()));
    Ok(apps)
}

pub fn open(path: &str) -> Result<()> {
    platform::open(&platform::Target::from_path(path)?)
}

pub fn check_setup(path: &str, title: &str) -> Result<()> {
    platform::check_setup(&platform::Target::from_path(path)?, title.trim())
}

pub fn validate(app: &DesktopApp) -> Result<()> {
    require(
        !app.name.trim().is_empty() && app.name.len() <= 300,
        "앱 이름을 입력하세요.",
    )?;
    require(
        app.window_title.len() <= 500 && !app.window_title.contains('\0'),
        "창 제목을 다시 입력하세요.",
    )?;
    platform::Target::from_path(&app.path)?;
    Shortcut::parse(&app.prepare_shortcut)?;
    Shortcut::parse(&app.send_shortcut)?;
    Ok(())
}

pub fn deliver(root: &Path, app: &DesktopApp, prompt: &str) -> Result<()> {
    let prepare = Shortcut::parse(&app.prepare_shortcut)?;
    let send = Shortcut::parse(&app.send_shortcut)?;
    let _lock = lock_input(root)?;
    platform::deliver(
        &platform::Target::from_path(&app.path)?,
        app,
        prompt,
        prepare.as_ref(),
        send.as_ref(),
    )
}

#[cfg(windows)]
pub(crate) fn activate_for_manual_run(root: &Path, app: &DesktopApp) -> Result<()> {
    let _lock = lock_input(root)?;
    let target = platform::Target::from_path(&app.path)?;
    platform::activate_for_manual_run(&target, &app.window_title)
}

fn lock_input(root: &Path) -> Result<File> {
    // Serialize window activation and temporary clipboard use across processes.
    let lock = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(root.join("desktop-input.lock"))
        .map_err(err)?;
    lock.lock().map_err(err)?;
    Ok(lock)
}

fn valid_path_text(path: &str) -> Result<()> {
    require(
        !path.is_empty() && !path.contains(['\0', '\n', '\r']),
        "설치한 앱을 다시 선택하세요.",
    )
}

fn title_matches(title: &str, filter: &str) -> bool {
    title.to_lowercase().contains(&filter.to_lowercase())
}

fn wait_for<T>(seconds: u64, mut attempt: impl FnMut() -> Option<T>) -> Option<T> {
    let end = Instant::now() + Duration::from_secs(seconds);
    loop {
        if let Some(value) = attempt() {
            return Some(value);
        }
        if Instant::now() >= end {
            return None;
        }
        thread::sleep(Duration::from_millis(100));
    }
}

fn contains_prompt(value: &str, prompt: &str) -> bool {
    let value = value.replace("\r\n", "\n");
    let prompt = prompt.replace("\r\n", "\n");
    // Some accessibility text providers include the editor's final paragraph separator.
    value == prompt || value.strip_suffix('\n') == Some(prompt.as_str())
}
