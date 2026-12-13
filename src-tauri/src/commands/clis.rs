use super::{blocking, ManagerState};
use crate::{
    ai_cli::{self, CliReadiness},
    models::{AgentId, CliInfo, CliKind, CustomCli},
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

#[tauri::command]
pub async fn register_custom_cli(
    manager: ManagerState<'_>,
    id: Option<uuid::Uuid>,
    cli: CustomCli,
) -> Result<CliInfo> {
    let manager = manager.inner().clone();
    blocking(move || manager.register_custom_cli(id, cli)).await
}

#[tauri::command]
pub async fn install_cli(
    manager: ManagerState<'_>,
    kind: CliKind,
    make_default: bool,
) -> Result<CliInfo> {
    let manager = manager.inner().clone();
    blocking(move || manager.install_cli(kind, make_default, ai_cli::register_user_path)).await
}

#[tauri::command]
pub async fn uninstall_cli(manager: ManagerState<'_>, kind: AgentId) -> Result<CliInfo> {
    let manager = manager.inner().clone();
    blocking(move || match kind {
        AgentId::BuiltIn(kind) => manager.uninstall_cli(kind, ai_cli::unregister_user_path),
        AgentId::Custom(id) => manager.disconnect_custom_cli(id),
    })
    .await
}

#[tauri::command]
pub async fn open_cli_login(kind: CliKind, path: String) -> Result<()> {
    blocking(move || ai_cli::open_login(kind, &path)).await
}

#[tauri::command]
pub async fn check_cli_setup(
    kind: CliKind,
    path: String,
    directory: Option<String>,
) -> Result<CliReadiness> {
    blocking(move || ai_cli::check_setup(kind, &path, directory.as_deref())).await
}
