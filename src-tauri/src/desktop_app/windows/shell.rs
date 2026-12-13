use super::{err, require, valid_path_text, InstalledApp, Result};
use ::windows::{
    core::{w, Interface, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::RPC_E_CHANGED_MODE,
        Storage::EnhancedStorage::{PKEY_AppUserModel_ID, PKEY_Link_TargetParsingPath},
        System::Com::{
            CoInitializeEx, CoTaskMemFree, CoUninitialize, IBindCtx, COINIT_APARTMENTTHREADED,
        },
        UI::Shell::{
            BHID_EnumItems, FOLDERID_AppsFolder, FOLDERID_CommonPrograms, FOLDERID_Programs,
            IEnumShellItems, IShellItem, IShellItem2, SHCreateItemFromParsingName,
            SHCreateItemInKnownFolder, SHGetIDListFromObject, SHGetKnownFolderItem,
            SHGetKnownFolderPath, ShellExecuteExW, KF_FLAG_DEFAULT, SEE_MASK_FLAG_NO_UI,
            SEE_MASK_IDLIST, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW, SIGDN_NORMALDISPLAY,
            SIGDN_PARENTRELATIVEPARSING,
        },
    },
};
use std::{
    fs::{self, DirEntry},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

const PREFIX: &str = "shell:AppsFolder\\";
const APP_ERROR: &str = "설치한 앱을 찾을 수 없습니다. 목록에서 앱을 다시 선택하세요.";

pub(super) struct Com(bool);

impl Com {
    pub(super) fn enter() -> Result<Self> {
        let status = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
        if status == RPC_E_CHANGED_MODE {
            return Ok(Self(false));
        }
        status.ok().map_err(err)?;
        Ok(Self(true))
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

pub(crate) enum Target {
    Executable(PathBuf),
    StartApp {
        id: String,
        executable: Option<PathBuf>,
    },
}

impl Target {
    pub(crate) fn from_path(path: &str) -> Result<Self> {
        valid_path_text(path)?;
        let Some(id) = path.strip_prefix(PREFIX) else {
            return executable(path).map(Self::Executable).ok_or_else(|| {
                "앱 목록에서 선택하거나 설치한 앱의 .exe 파일을 선택하세요.".into()
            });
        };
        require(valid_id(id), APP_ERROR)?;
        let _com = Com::enter()?;
        let item = app_item(id)?;
        let executable = linked_executable(&item).filter(|exe| matches_distinct_app(id, exe));
        Ok(Self::StartApp {
            id: id.into(),
            executable,
        })
    }

    pub(crate) fn open(&self) -> Result<()> {
        match self {
            Self::Executable(path) => {
                let mut command = Command::new(path);
                command
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null());
                if let Some(directory) = path.parent() {
                    command.current_dir(directory);
                }
                command.spawn().map_err(err)?;
                Ok(())
            }
            Self::StartApp { id, .. } => open_start_app(id),
        }
    }
}

fn executable(path: &str) -> Option<PathBuf> {
    let path = Path::new(path);
    let extension = path.extension()?.to_str()?;
    (path.is_absolute() && path.is_file() && extension.eq_ignore_ascii_case("exe"))
        .then(|| path.canonicalize().ok())
        .flatten()
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 256
        && id
            .bytes()
            .all(|value| value.is_ascii_alphanumeric() || b"_.-!".contains(&value))
}

fn matches_distinct_app(id: &str, path: &Path) -> bool {
    // Packaged apps and browser web apps can share an executable with other windows.
    !id.contains('!')
        && !matches!(
            path.file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("")
                .to_ascii_lowercase()
                .as_str(),
            "chrome.exe"
                | "chrome_proxy.exe"
                | "msedge.exe"
                | "msedge_proxy.exe"
                | "firefox.exe"
                | "brave.exe"
        )
}

fn app_item(id: &str) -> Result<IShellItem> {
    unsafe { SHCreateItemInKnownFolder(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, &HSTRING::from(id)) }
        .or_else(|_| shell_item(&format!("{PREFIX}{id}")))
        .map_err(|_| APP_ERROR.into())
}

fn open_start_app(id: &str) -> Result<()> {
    let _com = Com::enter()?;
    let item = app_item(id)?;
    let pidl = unsafe { SHGetIDListFromObject(&item) }.map_err(err)?;
    let mut execute = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_IDLIST | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpVerb: w!("open"),
        lpIDList: pidl.cast(),
        nShow: 1,
        ..Default::default()
    };
    let result = unsafe { ShellExecuteExW(&mut execute) }.map_err(err);
    unsafe { CoTaskMemFree(Some(pidl.cast())) };
    result
}

pub(crate) fn open_web_page(url: &str) -> Result<()> {
    let _com = Com::enter()?;
    let url = HSTRING::from(url);
    let mut execute = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
        lpVerb: w!("open"),
        lpFile: PCWSTR(url.as_ptr()),
        nShow: 1,
        ..Default::default()
    };
    unsafe { ShellExecuteExW(&mut execute) }.map_err(err)
}

pub(crate) fn installed() -> Result<Vec<InstalledApp>> {
    let _com = Com::enter()?;
    if let Ok(apps) = shell_apps() {
        if !apps.is_empty() {
            return Ok(apps);
        }
    }
    Ok([FOLDERID_Programs, FOLDERID_CommonPrograms]
        .iter()
        .filter_map(|id| {
            take_string(unsafe { SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None) }.ok()?)
        })
        .flat_map(|directory| scan_shortcuts(Path::new(&directory)))
        .collect())
}

fn shell_apps() -> Result<Vec<InstalledApp>> {
    let folder: IShellItem =
        unsafe { SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None) }
            .or_else(|_| shell_item("shell:AppsFolder"))
            .map_err(err)?;
    let items: IEnumShellItems =
        unsafe { folder.BindToHandler(None::<&IBindCtx>, &BHID_EnumItems) }.map_err(err)?;
    let mut apps = Vec::new();
    loop {
        let mut item = [None];
        unsafe { items.Next(&mut item, None) }.map_err(err)?;
        let Some(item) = item[0].take() else {
            break;
        };
        if let Some(app) = installed_app(&item) {
            apps.push(app);
        }
    }
    Ok(apps)
}

fn shell_item(path: &str) -> ::windows::core::Result<IShellItem> {
    unsafe { SHCreateItemFromParsingName(&HSTRING::from(path), None::<&IBindCtx>) }
}

fn scan_shortcuts(directory: &Path) -> Vec<InstalledApp> {
    let Ok(entries) = fs::read_dir(directory) else {
        return Vec::new();
    };
    entries.flatten().flat_map(shortcut_entry).collect()
}

fn shortcut_entry(entry: DirEntry) -> Vec<InstalledApp> {
    let path = entry.path();
    if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
        return scan_shortcuts(&path);
    }
    shortcut_app(&path).into_iter().collect()
}

fn shortcut_app(path: &Path) -> Option<InstalledApp> {
    if !path.extension()?.eq_ignore_ascii_case("lnk") {
        return None;
    }
    let item = shell_item(path.to_str()?).ok()?;
    let executable = linked_executable(&item)?;
    let name = path.file_stem()?.to_str()?.to_owned();
    Some(InstalledApp {
        name,
        path: executable.to_str()?.to_owned(),
    })
}

fn installed_app(item: &IShellItem) -> Option<InstalledApp> {
    let name = take_string(unsafe { item.GetDisplayName(SIGDN_NORMALDISPLAY) }.ok()?)?;
    let id = take_string(unsafe { item.GetDisplayName(SIGDN_PARENTRELATIVEPARSING) }.ok()?)
        .filter(|id| valid_id(id))
        .or_else(|| item_id(item));
    let path = match id {
        Some(id) => format!("{PREFIX}{id}"),
        None => linked_executable(item)?.to_str()?.to_owned(),
    };
    Some(InstalledApp { name, path })
}

fn item_id(item: &IShellItem) -> Option<String> {
    let item: IShellItem2 = item.cast().ok()?;
    take_string(unsafe { item.GetString(&PKEY_AppUserModel_ID) }.ok()?).filter(|id| valid_id(id))
}

fn linked_executable(item: &IShellItem) -> Option<PathBuf> {
    let item: IShellItem2 = item.cast().ok()?;
    let path = take_string(unsafe { item.GetString(&PKEY_Link_TargetParsingPath) }.ok()?)?;
    executable(&path)
}

pub(super) fn take_string(pointer: PWSTR) -> Option<String> {
    if pointer.is_null() {
        return None;
    }
    let value = unsafe { pointer.to_string() }.ok();
    unsafe { CoTaskMemFree(Some(pointer.0.cast())) };
    value.filter(|value| !value.is_empty())
}
