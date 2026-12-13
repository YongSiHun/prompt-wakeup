mod accessibility;
mod clipboard;

use self::{
    accessibility::{Element, KeyEvents},
    clipboard::Pasteboard,
};
use super::{
    contains_prompt, err, require, title_matches, valid_path_text, wait_for, DesktopApp,
    InstalledApp, Result, Shortcut, DRAFT_ERROR, EDITOR_ERROR, FOCUS_ERROR, PASTE_ERROR,
};
use objc2::{
    rc::{autoreleasepool, Retained},
    runtime::NSObjectProtocol,
};
use objc2_app_kit::NSRunningApplication;
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

pub(super) struct Target(PathBuf);

impl Target {
    pub(super) fn from_path(path: &str) -> Result<Self> {
        valid_path_text(path)?;
        let path = Path::new(path);
        require(
            path.is_absolute() && is_bundle(path),
            "응용 프로그램에서 설치한 .app을 선택하세요.",
        )?;
        Ok(Self(path.canonicalize().map_err(err)?))
    }

    pub(super) fn open(&self) -> Result<()> {
        let status = Command::new("/usr/bin/open")
            .arg("-a")
            .arg(&self.0)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map_err(err)?;
        require(
            status.success(),
            "앱을 열 수 없습니다. 설치한 앱을 다시 선택하세요.",
        )
    }
}

pub(super) fn open(target: &Target) -> Result<()> {
    target.open()
}

pub(super) fn installed() -> Result<Vec<InstalledApp>> {
    let mut roots = vec![
        PathBuf::from("/Applications"),
        PathBuf::from("/System/Applications"),
    ];
    roots.extend(dirs::home_dir().map(|home| home.join("Applications")));
    Ok(roots.iter().flat_map(|root| scan(root, true)).collect())
}

fn scan(directory: &Path, include_subfolders: bool) -> Vec<InstalledApp> {
    let Ok(entries) = fs::read_dir(directory) else {
        return Vec::new();
    };
    entries
        .flatten()
        .flat_map(|entry| bundle_or_subfolder(&entry.path(), include_subfolders))
        .collect()
}

fn bundle_or_subfolder(path: &Path, include_subfolders: bool) -> Vec<InstalledApp> {
    if is_bundle(path) {
        return bundle_info(path).into_iter().collect();
    }
    if include_subfolders && path.is_dir() {
        return scan(path, false);
    }
    Vec::new()
}

fn is_bundle(path: &Path) -> bool {
    path.extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("app"))
        && path.join("Contents/Info.plist").is_file()
}

fn bundle_info(path: &Path) -> Option<InstalledApp> {
    Some(InstalledApp {
        name: path.file_stem()?.to_str()?.to_owned(),
        path: path.canonicalize().ok()?.to_str()?.to_owned(),
    })
}

pub(super) fn check_setup(_: &Target, _: &str) -> Result<()> {
    require(
        KeyEvents::interactive(),
        "화면 잠금을 풀어야 데스크톱 앱을 실행할 수 있습니다.",
    )?;
    KeyEvents::check_permissions().map(|_| ())
}

pub(super) fn deliver(
    target: &Target,
    app: &DesktopApp,
    prompt: &str,
    prepare: Option<&Shortcut>,
    send: Option<&Shortcut>,
) -> Result<()> {
    autoreleasepool(|_| {
        let keyboard = KeyEvents::check_permissions()?;
        let window = Window::activate(target, &app.window_title)?;
        if let Some(shortcut) = prepare {
            window.press(&keyboard, shortcut)?;
        }
        let (field, value) = wait_for(8, || window.focused_editor()).ok_or(EDITOR_ERROR)?;
        require(contains_prompt(&value, ""), DRAFT_ERROR)?;
        paste(&window, &keyboard, &field, prompt)?;
        if let Some(shortcut) = send {
            require(window.has_value(&field, prompt), PASTE_ERROR)?;
            window.press(&keyboard, shortcut)?;
        }
        Ok(())
    })
}

fn paste(window: &Window, keyboard: &KeyEvents, field: &Element, prompt: &str) -> Result<()> {
    let mut board = Pasteboard::stage(prompt)?;
    let result = (|| {
        require(window.has_value(field, ""), DRAFT_ERROR)?;
        require(
            board.still_owns(),
            "클립보드 내용이 바뀌어 실행을 중단했습니다.",
        )?;
        window.press(keyboard, &Shortcut::paste())?;
        wait_for(3, || window.has_value(field, prompt).then_some(()))
            .ok_or_else(|| PASTE_ERROR.to_owned())
    })();
    let restored = board.restore();
    result.and(restored)
}

struct Window {
    process: Retained<NSRunningApplication>,
    app: Element,
    window: Element,
}

impl Window {
    fn activate(target: &Target, filter: &str) -> Result<Self> {
        require(
            KeyEvents::interactive(),
            "화면 잠금을 풀어야 데스크톱 앱을 실행할 수 있습니다.",
        )?;
        target.open()?;
        let (app, process) = wait_for(15, || {
            let current = Element::frontmost_app()?;
            let process = running_process(&current)?;
            let path = process.bundleURL()?.path()?;
            let path = PathBuf::from(path.to_string()).canonicalize().ok()?;
            (path == target.0).then_some((current, process))
        })
        .ok_or(FOCUS_ERROR)?;
        app.set_timeout();
        app.prepare_accessibility();
        let window = wait_for(8, || app.element("AXFocusedWindow")).ok_or(FOCUS_ERROR)?;
        let window = pick_window(&app, window, filter)?;
        let result = Self {
            process,
            app,
            window,
        };
        wait_for(3, || result.active().then_some(())).ok_or(FOCUS_ERROR)?;
        Ok(result)
    }

    fn active(&self) -> bool {
        KeyEvents::interactive()
            && Element::frontmost_app()
                .and_then(|app| running_process(&app))
                .is_some_and(|process| self.process.isEqual(Some(&process)))
            && self
                .app
                .element("AXFocusedWindow")
                .is_some_and(|window| window.same(&self.window))
    }

    fn focused_editor(&self) -> Option<(Element, String)> {
        if !self.active() {
            return None;
        }
        let field = self.app.element("AXFocusedUIElement")?;
        let value = field.editor_text()?;
        Some((field, value))
    }

    fn has_value(&self, expected: &Element, value: &str) -> bool {
        self.focused_editor()
            .is_some_and(|(field, text)| field.same(expected) && contains_prompt(&text, value))
    }

    fn press(&self, keyboard: &KeyEvents, shortcut: &Shortcut) -> Result<()> {
        require(self.active(), FOCUS_ERROR)?;
        keyboard.press(self.process.processIdentifier(), shortcut)
    }
}

fn running_process(app: &Element) -> Option<Retained<NSRunningApplication>> {
    NSRunningApplication::runningApplicationWithProcessIdentifier(app.pid()?)
}

fn pick_window(app: &Element, current: Element, filter: &str) -> Result<Element> {
    if filter.is_empty()
        || current
            .title()
            .is_some_and(|title| title_matches(&title, filter))
    {
        return Ok(current);
    }
    let mut matches = app.windows().into_iter().filter(|window| {
        window
            .title()
            .is_some_and(|title| title_matches(&title, filter))
    });
    let window = matches
        .next()
        .ok_or("연결에 지정한 제목의 창을 찾을 수 없습니다.")?;
    require(
        matches.next().is_none(),
        "창 제목에 해당하는 창이 여러 개 있습니다.",
    )?;
    window.raise()?;
    Ok(window)
}
