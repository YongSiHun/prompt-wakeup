use super::{blocking, ManagerState};
use crate::{
    desktop_app::{self, InstalledApp},
    models::{DesktopApp, DesktopConnection},
    storage::Result,
};

#[tauri::command]
pub async fn installed_desktop_apps() -> Result<Vec<InstalledApp>> {
    blocking(desktop_app::installed).await
}

#[tauri::command]
pub async fn open_desktop_app(path: String) -> Result<()> {
    blocking(move || desktop_app::open(&path)).await
}

#[tauri::command]
pub async fn check_desktop_setup(path: String, window_title: String) -> Result<()> {
    blocking(move || desktop_app::check_setup(&path, &window_title)).await
}

#[tauri::command]
pub async fn save_desktop_app(
    manager: ManagerState<'_>,
    id: Option<String>,
    app: DesktopApp,
) -> Result<DesktopConnection> {
    let manager = manager.inner().clone();
    blocking(move || manager.save_desktop_app(id, app)).await
}

#[tauri::command]
pub async fn remove_desktop_app(manager: ManagerState<'_>, id: String) -> Result<()> {
    let manager = manager.inner().clone();
    blocking(move || manager.remove_desktop_app(&id)).await
}
