use super::{blocking, ManagerState};
use crate::{scheduler::Preferences, storage::Result};

#[tauri::command]
// IPC · 앱 환경 설정 저장
pub async fn save_settings(manager: ManagerState<'_>, settings: Preferences) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.settings(settings)).await
}
