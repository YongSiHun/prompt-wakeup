use super::{blocking, ManagerState};
use crate::{
    models::{AgentId, AgentIntegrations},
    scheduler::Preferences,
    storage::Result,
};

#[tauri::command]
// IPC · 앱 환경 설정 저장
pub async fn save_settings(manager: ManagerState<'_>, settings: Preferences) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.settings(settings)).await
}

#[tauri::command]
pub async fn agent_integrations(
    manager: ManagerState<'_>,
    kind: AgentId,
) -> Result<AgentIntegrations> {
    let manager = manager.inner().clone();
    blocking(move || manager.agent_integrations(kind)).await
}

#[tauri::command]
pub async fn save_agent_integrations(
    manager: ManagerState<'_>,
    kind: AgentId,
    integrations: AgentIntegrations,
) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.save_agent_integrations(kind, integrations)).await
}
