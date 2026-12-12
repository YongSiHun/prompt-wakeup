use super::{blocking, ManagerState};
use crate::{
    runtime,
    scheduler::AppSnapshot,
    storage::{err, Result},
};
use serde::Deserialize;
use tauri::Manager;

const FIRST_EXECUTION_PAGE: usize = 20;

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CloseAction {
    Tray,
    Quit,
}

#[tauri::command]
// IPC · 앱 화면에 필요한 요약 조회
pub async fn snapshot(
    manager: ManagerState<'_>,
    execution_limit: Option<usize>,
) -> Result<AppSnapshot> {
    let manager = manager.inner().clone();
    blocking(move || manager.overview(execution_limit.unwrap_or(FIRST_EXECUTION_PAGE).max(1))).await
}

#[tauri::command]
// IPC · 창 숨김 또는 앱 종료
pub async fn close_app(app: tauri::AppHandle, action: CloseAction) -> Result<()> {
    match action {
        CloseAction::Tray => app
            .get_webview_window("main")
            .ok_or("앱 창을 찾을 수 없습니다.")?
            .hide()
            .map_err(err),
        CloseAction::Quit => runtime::quit(&app).await,
    }
}
