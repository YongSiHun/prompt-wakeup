use super::*;
use crate::models::{
    DesktopConnection, ExecutionRecord, Schedule, ScheduleStatus, ScheduleTarget, TargetLabel,
};

#[test]
fn legacy_targets_still_read_and_write_flat_cli_fields() {
    let directory = tempfile::tempdir().unwrap();
    let input = crate::test_support::input(directory.path());
    let stored = serde_json::json!({
        "id": "legacy",
        "name": input.name,
        "status": "pending",
        "cli": "codex",
        "cli_path": crate::test_support::cli_path(directory.path()),
        "working_directory": directory.path(),
        "prompt": input.prompt,
        "scheduled_at": input.scheduled_at,
        "timezone": input.timezone,
        "local_time": input.local_time
    });
    let schedule: Schedule = serde_json::from_value(stored.clone()).unwrap();
    assert_eq!(schedule.input, input);
    assert_eq!(serde_json::to_value(schedule).unwrap(), stored);
}

#[test]
fn desktop_target_and_record_keep_the_saved_app_name() {
    let directory = tempfile::tempdir().unwrap();
    let mut input = crate::test_support::input(directory.path());
    input.target = ScheduleTarget::Desktop {
        desktop: DesktopConnection {
            id: "app-1".into(),
            app: DesktopApp {
                name: "테스트 앱".into(),
                path: "some-location".into(),
                window_title: "작업".into(),
                prepare_shortcut: "CmdOrCtrl+N".into(),
                send_shortcut: "Enter".into(),
            },
        },
    };
    let schedule = Schedule {
        id: "task".into(),
        input,
        status: ScheduleStatus::Pending,
    };
    let stored = serde_json::to_value(&schedule).unwrap();
    assert!(stored.get("working_directory").is_none());
    assert_eq!(stored["desktop"]["send_shortcut"], "Enter");
    let reloaded: Schedule = serde_json::from_value(stored).unwrap();
    assert_eq!(reloaded, schedule);
    assert_desktop_record(&reloaded);
}

fn assert_desktop_record(schedule: &Schedule) {
    let record = ExecutionRecord::new(schedule);
    assert_eq!(
        record.target,
        TargetLabel::Desktop {
            desktop_name: "테스트 앱".into()
        }
    );
    assert_eq!(record.prompt, Some(schedule.input.prompt.clone()));
}

#[test]
fn desktop_shortcuts_accept_key_combinations_without_commands() {
    let shortcut = Shortcut::parse("Ctrl+Shift+N").unwrap().unwrap();
    assert!(shortcut.key == Key::Letter(b'N'));
    assert!(Shortcut::parse("Ctrl+Ctrl+N").is_err());
    assert!(Shortcut::parse("Ctrl+N; start").is_err());
    assert!(Shortcut::parse("").unwrap().is_none());
}

#[test]
fn pasted_value_matches_multiline_prompt() {
    assert!(contains_prompt("한글\r\n요청\n", "한글\n요청"));
    assert!(!contains_prompt("한글 요청", "한글\n요청"));
}
