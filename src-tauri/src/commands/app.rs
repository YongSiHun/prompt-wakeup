use super::{blocking, ManagerState};
use crate::{
    models::Snapshot,
    scheduler::SchedulerManager,
    storage::{err, Result},
};
use std::sync::Arc;

#[tauri::command]
// 저장 중 잠금 대기와 큰 이력 복사가 UI 스레드를 막지 않도록 한다.
pub async fn snapshot(manager: ManagerState<'_>) -> Result<Snapshot> {
    let manager = manager.inner().clone();
    blocking(move || manager.snapshot()).await
}

#[tauri::command]
// IPC: 트레이·종료 처리.
pub async fn close_app(app: tauri::AppHandle, action: String) -> Result<()> {
    use tauri::Manager;
    match action.as_str() {
        "tray" => app
            .get_webview_window("main")
            .ok_or("앱 창을 찾을 수 없습니다.")?
            .hide()
            .map_err(err),
        "quit" => {
            let manager = app.state::<Arc<SchedulerManager>>().inner().clone();
            blocking(move || manager.stop()).await?;
            app.exit(0);
            Ok(())
        }
        _ => Err("종료 방식을 선택하세요.".into()),
    }
}
