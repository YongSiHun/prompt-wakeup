use crate::models::*;
use chrono::{DateTime, Utc};
use std::path::{Path, PathBuf};

// 테스트 · input
pub(crate) fn cli_path(directory: &Path) -> PathBuf {
    directory.join(if cfg!(windows) { "codex.cmd" } else { "codex" })
}

pub(crate) fn input(directory: &Path) -> ScheduleInput {
    let cli = cli_path(directory);
    std::fs::write(&cli, version_fixture()).unwrap();
    make_executable(&cli);
    let time =
        DateTime::from_timestamp((Utc::now() + chrono::Duration::hours(1)).timestamp(), 0).unwrap();
    ScheduleInput {
        name: "한글 예약".into(),
        target: ScheduleTarget::Cli(CliTarget {
            agent: ScheduleAgent {
                cli: CliKind::Codex.into(),
                cli_options: None,
                integrations: AgentIntegrations::default(),
                role: None,
                nickname: String::new(),
                cli_path: cli.to_string_lossy().into(),
            },
            working_directory: directory.to_string_lossy().into(),
            additional_directories: Vec::new(),
            approve_edits: false,
            trust_gemini_workspace: false,
        }),
        prompt: "한글 ' \" & $(touch bad) \n다음 줄 %PATH%".into(),
        participants: Vec::new(),
        scheduled_at: time,
        timezone: "Asia/Seoul".into(),
        local_time: local_time(time),
    }
}
// 테스트 · local time
pub(crate) fn local_time(time: DateTime<Utc>) -> String {
    time.with_timezone(&chrono_tz::Asia::Seoul)
        .format("%Y-%m-%dT%H:%M:%S")
        .to_string()
}
// 테스트 · version fixture
fn version_fixture() -> &'static str {
    if cfg!(windows) {
        "@echo off\r\necho fake-cli 1.0\r\nexit /b 0\r\n"
    } else {
        "#!/bin/sh\necho fake-cli 1.0\n"
    }
}
#[cfg(unix)]
// 테스트 · make executable
pub(crate) fn make_executable(path: &std::path::Path) {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700)).unwrap();
}
#[cfg(not(unix))]
// 테스트 · make executable
pub(crate) fn make_executable(_: &std::path::Path) {}
