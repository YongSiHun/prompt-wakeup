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
    default_directory: String,
    theme: String,
    retention_days: u32,
}

impl From<&Settings> for Preferences {
    // 변환 · 화면용 환경 설정
    fn from(settings: &Settings) -> Self {
        Self {
            default_cli: settings.default_cli,
            default_directory: settings.default_directory.clone(),
            theme: settings.theme.clone(),
            retention_days: settings.retention_days,
        }
    }
}

pub struct SettingsService;
impl SettingsService {
    // 설정 · 입력 검증과 CLI 연결 정보 보존
    pub fn update(previous: &Settings, input: Preferences) -> Result<Settings> {
        let next = Settings {
            default_cli: input.default_cli,
            default_directory: input.default_directory,
            theme: input.theme,
            retention_days: input.retention_days,
            custom_cli_paths: previous.custom_cli_paths.clone(),
        };
        Self::validate(&next)?;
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
            "사용할 테마를 선택하세요.",
        )?;
        require(
            (1..=3650).contains(&settings.retention_days),
            "실행 이력 보관 기간을 1~3650일로 입력하세요.",
        )?;
        require(
            settings
                .custom_cli_paths
                .keys()
                .all(|key| CliKind::ALL.iter().any(|kind| kind.name() == key)),
            "사용자 지정 CLI 종류가 올바르지 않습니다.",
        )
    }
}
