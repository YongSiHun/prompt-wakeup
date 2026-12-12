use super::{blocking, ManagerState};
use crate::{
    models::{CliInfo, CliKind},
    storage::Result,
};

#[tauri::command]
// IPC · 설치된 CLI 연결 조회
pub async fn detect_clis(manager: ManagerState<'_>) -> Result<Vec<CliInfo>> {
    let manager = manager.inner().clone();
    blocking(move || manager.detect_clis()).await
}

#[tauri::command]
// IPC · 수동 선택한 CLI 경로 등록
pub async fn manual_cli(manager: ManagerState<'_>, kind: CliKind, path: String) -> Result<CliInfo> {
    let manager = manager.inner().clone();
    blocking(move || manager.register_cli(kind, path)).await
}
