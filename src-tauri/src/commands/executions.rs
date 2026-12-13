use super::{blocking, ManagerState};
use crate::{
    scheduler::SavedPrompt,
    storage::{output_files::OutputPreview, Result},
};

#[tauri::command]
// IPC · 종료된 실행 이력 삭제
pub async fn delete_execution(manager: ManagerState<'_>, id: String) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.delete_execution(&id)).await
}

#[tauri::command]
pub async fn retry_execution(manager: ManagerState<'_>, id: String) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.retry_execution(&id)).await
}

#[tauri::command]
// IPC · 이력의 프롬프트 조회
pub async fn execution_prompt(manager: ManagerState<'_>, id: String) -> Result<SavedPrompt> {
    let manager = manager.inner().clone();
    blocking(move || manager.execution_prompt(&id)).await
}

#[tauri::command]
// IPC · 출력의 변경 여부와 미리보기 조회
pub async fn execution_output(
    manager: ManagerState<'_>,
    id: String,
    known_revision: Option<String>,
) -> Result<OutputPreview> {
    let manager = manager.inner().clone();
    blocking(move || manager.execution_output(&id, known_revision.as_deref())).await
}

#[tauri::command]
// IPC · 출력 파일 또는 폴더 열기
pub async fn open_execution_output(
    manager: ManagerState<'_>,
    id: String,
    folder: bool,
) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.open_execution_output(&id, folder)).await
}
