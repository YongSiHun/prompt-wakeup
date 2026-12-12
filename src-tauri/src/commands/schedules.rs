use super::{blocking, ManagerState};
use crate::{
    models::{Schedule, ScheduleInput},
    storage::Result,
};

#[tauri::command]
// IPC · 수정할 예약의 상세 정보
pub async fn schedule_details(manager: ManagerState<'_>, id: String) -> Result<Schedule> {
    let manager = manager.inner().clone();
    blocking(move || manager.schedule_details(&id)).await
}

#[tauri::command]
// IPC · 예약 등록 또는 수정
pub async fn save_schedule(
    manager: ManagerState<'_>,
    id: Option<String>,
    input: ScheduleInput,
) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.upsert(id, input)).await
}

#[tauri::command]
// IPC · 예약 동작 요청
pub async fn schedule_action(manager: ManagerState<'_>, id: String, action: String) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.action(id, &action)).await
}
