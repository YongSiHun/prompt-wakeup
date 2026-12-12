use crate::{
    models::{CliKind, Settings},
    security::require,
    storage::Result,
};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Deserialize, Serialize)]
pub struct Preferences {
    default_cli: Option<CliKind>,
    #[serde(default)]
    default_desktop_app: Option<String>,
    default_directory: String,
    theme: String,
    retention_days: u32,
}

impl From<&Settings> for Preferences {
    // 변환 · 화면용 환경 설정
    fn from(settings: &Settings) -> Self {
        Self {
            default_cli: settings.default_cli,
            default_desktop_app: settings.default_desktop_app.clone(),
            default_directory: settings.default_directory.clone(),
            theme: settings.theme.clone(),
            retention_days: settings.retention_days,
        }
    }
}

fn validate_default_app(settings: &Settings) -> Result<()> {
    let Some(id) = &settings.default_desktop_app else {
        return Ok(());
    };
    require(
        settings.default_cli.is_none(),
        "기본 에이전트를 하나만 선택하세요.",
    )?;
    require(
        id.strip_prefix(crate::desktop_app::INSTALLED_PREFIX)
            .is_some_and(|path| !path.is_empty())
            || settings.desktop_apps.iter().any(|app| &app.id == id),
        "기본으로 사용할 앱을 다시 선택하세요.",
    )
}

pub struct SettingsService;
impl SettingsService {
    // 설정 · 입력 검증과 CLI 연결 정보 보존
    pub fn update(previous: &Settings, input: Preferences) -> Result<Settings> {
        let next = Settings {
            default_cli: input.default_cli,
            default_desktop_app: input.default_desktop_app,
            default_directory: input.default_directory,
            theme: input.theme,
            retention_days: input.retention_days,
            ..previous.clone()
        };
        Self::validate(&next)?;
        validate_default_app(&next)?;
        if next.default_directory != previous.default_directory
            && !next.default_directory.is_empty()
        {
            let path = Path::new(&next.default_directory);
            require(
                path.is_absolute() && path.is_dir(),
                "기본 작업 폴더를 찾을 수 없습니다.",
            )?;
        }
        Ok(next)
    }

    // 검증 · 테마, 보관 기간 및 CLI 종류
    pub fn validate(settings: &Settings) -> Result<()> {
        require(
            ["system", "light", "dark"].contains(&settings.theme.as_str()),
            "화면 색상을 선택하세요.",
        )?;
        require(
            (1..=3650).contains(&settings.retention_days),
            "실행 기록을 보관할 기간을 1~3650일 사이로 입력하세요.",
        )?;
        require(
            settings
                .custom_cli_paths
                .keys()
                .all(|key| CliKind::ALL.iter().any(|kind| kind.name() == key)),
            "연결할 AI 에이전트를 다시 선택하세요.",
        )
    }
}
