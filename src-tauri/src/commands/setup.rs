use super::blocking;
use crate::storage::Result;
use serde::Deserialize;
#[cfg(not(windows))]
use std::process::{Command, Stdio};

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SetupPage {
    CodexCli,
    ClaudeCli,
    GeminiCli,
    GeminiAuth,
    NodeJs,
}

impl SetupPage {
    fn url(self) -> &'static str {
        match self {
            Self::CodexCli => "https://learn.chatgpt.com/docs/codex/cli",
            Self::ClaudeCli => "https://code.claude.com/docs/en/setup",
            Self::GeminiCli => "https://geminicli.com/docs/get-started/installation/",
            Self::GeminiAuth => {
                "https://geminicli.com/docs/get-started/authentication/#use-gemini-api-key"
            }
            Self::NodeJs => "https://nodejs.org/en/download",
        }
    }
}

#[tauri::command]
pub async fn open_setup_page(page: SetupPage) -> Result<()> {
    blocking(move || {
        open_page(page.url())
            .map_err(|error| format!("설치 안내를 브라우저에서 열지 못했습니다. {error}"))
    })
    .await
}

#[cfg(not(windows))]
fn open_page(url: &str) -> Result<()> {
    #[cfg(target_os = "macos")]
    let browser = "/usr/bin/open";
    #[cfg(not(target_os = "macos"))]
    let browser = "xdg-open";

    let status = Command::new(browser)
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(crate::storage::err)?;
    crate::security::require(status.success(), "기본 브라우저 설정을 확인하세요.")
}

#[cfg(windows)]
use self::windows::open_page;

#[cfg(windows)]
mod windows {
    use crate::storage::{err, Result};
    use ::windows::{
        core::{w, HSTRING, PCWSTR},
        Win32::{
            Foundation::RPC_E_CHANGED_MODE,
            System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
            UI::Shell::{
                ShellExecuteExW, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW,
            },
        },
    };

    struct Com(bool);

    impl Com {
        fn enter() -> Result<Self> {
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

    pub(super) fn open_page(url: &str) -> Result<()> {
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
}
