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
    CodexDesktop,
    ClaudeDesktop,
    GeminiDesktop,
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
            Self::CodexDesktop => "https://chatgpt.com/download/",
            Self::ClaudeDesktop => "https://claude.com/download",
            Self::GeminiDesktop => gemini_download(),
            Self::NodeJs => "https://nodejs.org/en/download",
        }
    }
}

fn gemini_download() -> &'static str {
    if cfg!(target_os = "macos") {
        "https://gemini.google/mac"
    } else {
        "https://gemini.google/desktop/"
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

#[cfg(windows)]
fn open_page(url: &str) -> Result<()> {
    crate::desktop_app::open_web_page(url)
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
