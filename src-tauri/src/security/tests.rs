use super::*;
use crate::{
    models::{AgentRole, ScheduleTarget},
    test_support::input,
};

#[test]
// 테스트 · utc local roundtrip and dst rejection
fn utc_local_roundtrip_and_dst_rejection() {
    let directory = tempfile::tempdir().unwrap();
    let mut input = input(directory.path());
    assert!(SecurityValidator::input(&input, true).is_ok());
    input.timezone = "America/New_York".into();
    input.local_time = "2027-11-07T01:30:00".into();
    input.scheduled_at = "2027-11-07T05:30:00Z".parse().unwrap();
    assert!(SecurityValidator::input(&input, false)
        .unwrap_err()
        .contains("두 번"));
    input.local_time = "2027-03-14T02:30:00".into();
    assert!(SecurityValidator::input(&input, false).is_err());
}

#[test]
// 테스트 · invalid path and empty prompt rejected
fn invalid_path_and_empty_prompt_rejected() {
    let directory = tempfile::tempdir().unwrap();
    let mut input = input(directory.path());
    input.prompt = " ".into();
    assert!(SecurityValidator::input(&input, true).is_err());
    input.prompt = "ok".into();
    let ScheduleTarget::Cli(target) = &mut input.target else {
        unreachable!()
    };
    target.agent.cli_path = "relative/codex".into();
    assert!(SecurityValidator::input(&input, true).is_err());
}

#[test]
fn multi_agent_reservations_require_one_orchestrator_and_support_thirty_members() {
    let directory = tempfile::tempdir().unwrap();
    let mut input = input(directory.path());
    let worker = input.target.cli().unwrap().agent.clone();
    input.participants.push(worker.clone());
    assert!(SecurityValidator::input(&input, true)
        .unwrap_err()
        .contains("한 명 지정"));

    input.participants[0].role = Some(AgentRole::Orchestrator);
    input
        .participants
        .resize(MAX_SCHEDULE_AGENTS - 1, worker.clone());
    SecurityValidator::input(&input, true).unwrap();

    input.participants[1].role = Some(AgentRole::Orchestrator);
    assert!(SecurityValidator::input(&input, true)
        .unwrap_err()
        .contains("한 명만"));
    input.participants.push(worker);
    assert!(SecurityValidator::input(&input, true)
        .unwrap_err()
        .contains("30개"));
}

#[cfg(unix)]
#[test]
// 테스트 · reject a CLI file without executable permissions
fn cli_requires_unix_execute_permission() {
    use std::os::unix::fs::PermissionsExt;
    let directory = tempfile::tempdir().unwrap();
    input(directory.path());
    let path = crate::test_support::cli_path(directory.path());
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).unwrap();
    assert!(SecurityValidator::executable(path.to_str().unwrap()).is_err());
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
    assert!(SecurityValidator::executable(path.to_str().unwrap()).is_ok());
}
