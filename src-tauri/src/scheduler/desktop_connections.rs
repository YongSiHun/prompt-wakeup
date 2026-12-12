use super::SchedulerManager;
use crate::{
    desktop_app,
    models::{DesktopApp, DesktopConnection},
    security::require,
    storage::Result,
};

impl SchedulerManager {
    pub fn save_desktop_app(
        &self,
        id: Option<String>,
        mut app: DesktopApp,
    ) -> Result<DesktopConnection> {
        app.name = app.name.trim().to_owned();
        app.path = app.path.trim().to_owned();
        app.window_title = app.window_title.trim().to_owned();
        desktop_app::validate(&app)?;
        let connection = DesktopConnection {
            id: id
                .clone()
                .unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
            app,
        };
        self.update_settings(|previous| {
            let mut next = previous.clone();
            match id {
                Some(id) => {
                    let saved = next
                        .desktop_apps
                        .iter_mut()
                        .find(|entry| entry.id == id)
                        .ok_or("연결된 앱을 찾을 수 없습니다.")?;
                    *saved = connection.clone();
                }
                None => {
                    use crate::desktop_app::INSTALLED_PREFIX;
                    let installed_id = format!("{INSTALLED_PREFIX}{}", connection.app.path);
                    if previous.default_desktop_app.as_deref() == Some(&installed_id) {
                        next.default_desktop_app = Some(connection.id.clone());
                    }
                    next.desktop_apps.push(connection.clone());
                }
            }
            Ok(next)
        })?;
        Ok(connection)
    }

    pub fn remove_desktop_app(&self, id: &str) -> Result<()> {
        self.update_settings(|previous| {
            let mut next = previous.clone();
            next.desktop_apps.retain(|entry| entry.id != id);
            require(
                next.desktop_apps.len() != previous.desktop_apps.len(),
                "연결된 앱을 찾을 수 없습니다.",
            )?;
            if next.default_desktop_app.as_deref() == Some(id) {
                next.default_desktop_app = None;
            }
            Ok(next)
        })
    }
}
