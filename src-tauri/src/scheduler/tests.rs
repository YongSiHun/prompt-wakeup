use super::*;
use crate::test_support::{input, local_time};

// 테스트 · setup
fn setup() -> (tempfile::TempDir, Arc<SchedulerManager>) {
    let directory = tempfile::tempdir().unwrap();
    let repository = StorageRepository::at(directory.path().join("data")).unwrap();
    (directory, SchedulerManager::open(repository).unwrap())
}

#[test]
fn quick_setup_reuses_an_installed_cli_and_saves_the_new_default() {
    let (directory, manager) = setup();
    let _ = input(directory.path());
    let path = crate::test_support::cli_path(directory.path())
        .to_str()
        .unwrap()
        .to_owned();
    manager.register_cli(CliKind::Codex, path.clone()).unwrap();

    let selected = manager.install_cli(CliKind::Codex, true).unwrap();
    assert_eq!(selected.executable_path, path);
    assert_eq!(
        manager.repository.snapshot().unwrap().settings.default_cli,
        Some(CliKind::Codex)
    );
}
fn managed_codex(manager: &SchedulerManager) -> (std::path::PathBuf, ScheduleInput) {
    let prefix = ai_cli::installation_prefix(&manager.repository.root, CliKind::Codex);
    let bin = if cfg!(windows) {
        prefix.clone()
    } else {
        prefix.join("bin")
    };
    std::fs::create_dir_all(&bin).unwrap();
    let job = input(&bin);
    let path = crate::test_support::cli_path(&bin)
        .to_string_lossy()
        .into_owned();
    assert!(
        manager
            .register_cli(CliKind::Codex, path)
            .unwrap()
            .managed_install
    );
    manager.install_cli(CliKind::Codex, true).unwrap();
    (prefix, job)
}

#[test]
fn managed_cli_removal_protects_pending_jobs() {
    let (_directory, manager) = setup();
    let (prefix, job) = managed_codex(&manager);
    manager.upsert(None, job).unwrap();
    assert!(manager.uninstall_cli(CliKind::Codex).is_err());
    assert!(prefix.is_dir());
}

#[test]
fn managed_cli_removal_clears_the_connection_and_default() {
    let (_directory, manager) = setup();
    let (prefix, _) = managed_codex(&manager);
    let info = manager.uninstall_cli(CliKind::Codex).unwrap();
    let saved = manager.repository.snapshot().unwrap();
    assert_eq!(
        (
            info.managed_install,
            prefix.exists(),
            saved.settings.default_cli,
            saved.settings.custom_cli_paths.get("codex")
        ),
        (false, false, None, None)
    );
}

// 테스트 · dispatch due
fn dispatch_due(manager: &SchedulerManager) {
    for id in manager.tick(Utc::now(), false).unwrap().due {
        manager.launch(&id, false).unwrap();
    }
}

#[test]
// 테스트 · create edit cancel delete preserves history
fn create_edit_cancel_delete_preserves_history() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let first = manager.snapshot().unwrap().schedules[0].clone();
    let mut updated = first.input;
    updated.name = "수정".into();
    manager.upsert(Some(first.id.clone()), updated).unwrap();
    assert_eq!(manager.snapshot().unwrap().schedules[0].input.name, "수정");
    manager.action(first.id.clone(), "cancel").unwrap();
    assert_eq!(
        manager.snapshot().unwrap().schedules[0].status,
        ScheduleStatus::Canceled
    );
    manager.action(first.id, "delete").unwrap();
    assert!(manager.snapshot().unwrap().schedules.is_empty());
}
#[test]
// 테스트 · simultaneous schedules remain independent
fn simultaneous_schedules_remain_independent() {
    let (directory, manager) = setup();
    let input = input(directory.path());
    manager.upsert(None, input.clone()).unwrap();
    let mut second = input;
    second.name = "두 번째 작업".into();
    manager.upsert(None, second).unwrap();
    let state = manager.snapshot().unwrap();
    assert_eq!(state.schedules.len(), 2);
    assert_ne!(state.schedules[0].id, state.schedules[1].id);
}
#[test]
// 테스트 · duplicate running job is rejected
fn duplicate_running_job_is_rejected() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let id = {
        let mut state = manager.state.lock().unwrap();
        state.schedules[0].status = ScheduleStatus::Launched;
        state.schedules[0].id.clone()
    };
    assert!(manager.launch(&id, true).is_err());
    assert!(manager.snapshot().unwrap().executions.is_empty());
}
#[test]
// 테스트 · restart restores future and marks past missed
fn restart_restores_future_and_marks_past_missed() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let mut state = manager.snapshot().unwrap();
    state.schedules.push(state.schedules[0].clone());
    state.schedules[1].id = uuid::Uuid::new_v4().to_string();
    state.schedules[1].input.scheduled_at = Utc::now() - chrono::Duration::seconds(10);
    manager.save(&state).unwrap();
    let reopened = SchedulerManager::open(manager.repository.clone())
        .unwrap()
        .snapshot()
        .unwrap();
    assert_eq!(reopened.schedules[0].status, ScheduleStatus::Pending);
    assert_eq!(reopened.schedules[1].status, ScheduleStatus::Missed);
}
#[test]
// 테스트 · resume gap marks due missed without launch
fn resume_gap_marks_due_missed_without_launch() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let time = manager.snapshot().unwrap().schedules[0].input.scheduled_at;
    manager.tick(time, true).unwrap();
    assert_eq!(
        manager.snapshot().unwrap().schedules[0].status,
        ScheduleStatus::Missed
    );
    assert!(manager.snapshot().unwrap().executions.is_empty());
}
#[test]
// 테스트 · result sets completion only after cli zero
fn result_sets_completion_only_after_cli_zero() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let schedule = manager.snapshot().unwrap().schedules[0].clone();
    let execution = ExecutionRecord::new(&schedule);
    let id = execution.id.clone();
    {
        let mut state = manager.state.lock().unwrap();
        state.schedules[0].status = ScheduleStatus::Launched;
        state.executions.push(execution);
    }
    let result = RunResult {
        execution_id: id.clone(),
        ended_at: Utc::now(),
        desktop_input_sent: false,
        exit_code: Some(0),
        error: None,
    };
    crate::storage::atomic(
        &manager.repository.run_path(&id, "result").unwrap(),
        &result,
    )
    .unwrap();
    assert!(manager.tick(Utc::now(), false).unwrap().changed);
    assert_eq!(
        manager.snapshot().unwrap().schedules[0].status,
        ScheduleStatus::Completed
    );
    assert!(!manager.tick(Utc::now(), false).unwrap().changed);
    manager.action(schedule.id, "delete").unwrap();
    assert_eq!(manager.snapshot().unwrap().executions.len(), 1);
}
#[test]
// 테스트 · simultaneous due jobs launch once each
fn simultaneous_due_jobs_launch_once_each() {
    let (directory, mut manager) = setup();
    let launches = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let count = launches.clone();
    Arc::get_mut(&mut manager).unwrap().job_launcher = Arc::new(move |_| {
        count.fetch_add(1, Ordering::SeqCst);
        Ok(())
    });
    let input = input(directory.path());
    manager.upsert(None, input.clone()).unwrap();
    let mut second = input;
    second.name = "두 번째 작업".into();
    manager.upsert(None, second).unwrap();
    let now = DateTime::from_timestamp(Utc::now().timestamp(), 0).unwrap();
    {
        let mut state = manager.state.lock().unwrap();
        for schedule in &mut state.schedules {
            schedule.input.scheduled_at = now;
            schedule.input.local_time = local_time(now);
        }
    }
    dispatch_due(&manager);
    dispatch_due(&manager);
    assert_eq!(launches.load(Ordering::SeqCst), 2);
    assert_eq!(manager.snapshot().unwrap().executions.len(), 2);
}
#[test]
fn update_cancels_desktop_reservations_and_preserves_history() {
    let (directory, manager) = setup();
    let repository = manager.repository.clone();
    let (finished, execution) = store_update_fixture(&repository, directory.path());
    drop(manager);

    let manager = SchedulerManager::open(repository.clone()).unwrap();
    let state = manager.snapshot().unwrap();
    assert_eq!(
        (state.schedules[0].status, state.schedules[1].status),
        (ScheduleStatus::Canceled, ScheduleStatus::Pending)
    );
    assert!(state.warnings[0].contains("데스크톱 앱 예약 1개"));
    assert!(manager.upsert(None, finished.input.clone()).is_err());
    assert_desktop_history(&manager, &state, finished, execution);

    let reopened = SchedulerManager::open(repository)
        .unwrap()
        .snapshot()
        .unwrap();
    assert_eq!(
        (reopened.schedules[0].status, reopened.warnings.len()),
        (ScheduleStatus::Canceled, 0)
    );
}

fn store_update_fixture(
    repository: &StorageRepository,
    directory: &Path,
) -> (Schedule, ExecutionRecord) {
    let mut scheduled = input(directory);
    let cli = Schedule {
        id: "cli".into(),
        input: scheduled.clone(),
        status: ScheduleStatus::Pending,
    };
    scheduled.target = serde_json::from_value(serde_json::json!({
        "desktop": {
            "id": "desktop-agent",
            "name": "테스트 앱",
            "path": "Fixture.exe",
            "send_shortcut": "Enter"
        }
    }))
    .unwrap();
    let desktop = Schedule {
        id: "legacy".into(),
        input: scheduled,
        status: ScheduleStatus::Pending,
    };
    let mut finished = desktop.clone();
    finished.id = "completed".into();
    finished.status = ScheduleStatus::Completed;
    let mut execution = ExecutionRecord::new(&finished);
    execution.prompt = None;
    execution.status = ExecutionStatus::InputSent;
    execution.ended_at = Some(Utc::now());

    repository
        .save("schedules.json", &[desktop, cli, finished.clone()])
        .unwrap();
    repository.save("executions.json", &[&execution]).unwrap();
    (finished, execution)
}

fn assert_desktop_history(
    manager: &SchedulerManager,
    state: &Snapshot,
    finished: Schedule,
    execution: ExecutionRecord,
) {
    assert_eq!(state.schedules[2], finished);
    let SavedPrompt::Schedule(text) = manager.execution_prompt(&execution.id).unwrap() else {
        panic!("저장된 예약의 요청 내용을 찾을 수 없습니다.");
    };
    assert_eq!(text, finished.input.prompt);
    assert_eq!(state.executions, vec![execution]);
}

#[test]
// 테스트 · changed future time cannot launch from stale due list
fn changed_future_time_cannot_launch_from_stale_due_list() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let id = manager.snapshot().unwrap().schedules[0].id.clone();
    assert!(!manager.launch(&id, false).unwrap());
    assert!(manager.snapshot().unwrap().executions.is_empty());
}
#[test]
// 테스트 · persistence failure does not automatically retry launch
fn persistence_failure_does_not_automatically_retry_launch() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let id = manager.snapshot().unwrap().schedules[0].id.clone();
    let path = manager.repository.root.join("executions.json");
    std::fs::create_dir(&path).unwrap();
    assert!(manager.launch(&id, true).is_err());
    assert_failed_execution(&manager);
    dispatch_due(&manager);
    assert_eq!(manager.snapshot().unwrap().executions.len(), 1);
}
// 테스트 · assert failed execution
fn assert_failed_execution(manager: &SchedulerManager) {
    let state = manager.snapshot().unwrap();
    assert_eq!(state.schedules[0].status, ScheduleStatus::Failed);
    assert_eq!(state.executions.len(), 1);
    assert_eq!(state.executions[0].status, ExecutionStatus::Failed);
}
#[test]
// 테스트 · idle poll does not write or request refresh
fn idle_poll_does_not_write_or_request_refresh() {
    let (_directory, manager) = setup();
    let path = manager.repository.root.join("schedules.json");
    assert!(!path.exists());
    let outcome = manager.tick(Utc::now(), false).unwrap();
    assert!(!outcome.changed);
    assert!(outcome.due.is_empty());
    assert!(!path.exists());
}
#[test]
// 테스트 · settings change does not rewrite schedule backup
fn settings_change_does_not_rewrite_schedule_backup() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let path = manager.repository.root.join("schedules.json");
    let previous = std::fs::read(&path).unwrap();
    assert!(!path.with_extension("json.bak").exists());
    let mut settings = manager.current_settings().unwrap();
    settings.theme = "dark".into();
    manager.settings((&settings).into()).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), previous);
    assert!(!path.with_extension("json.bak").exists());
}

#[test]
// 테스트 · 취소한 예약의 즉시 실행 차단
fn canceled_schedule_cannot_be_run_manually() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let id = manager.snapshot().unwrap().schedules[0].id.clone();
    manager.action(id.clone(), "cancel").unwrap();

    assert!(manager.launch(&id, true).is_err());
    assert!(manager.snapshot().unwrap().executions.is_empty());
}

#[test]
// 테스트 · 이력 기반 대기 상태 복구
fn restart_repairs_a_pending_status_when_history_already_finished() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let mut execution = ExecutionRecord::new(&manager.snapshot().unwrap().schedules[0]);
    execution.status = ExecutionStatus::Completed;
    execution.ended_at = Some(Utc::now());
    manager
        .repository
        .save("executions.json", &vec![execution])
        .unwrap();

    let reopened = SchedulerManager::open(manager.repository.clone()).unwrap();
    assert_eq!(
        reopened.snapshot().unwrap().schedules[0].status,
        ScheduleStatus::Completed
    );
}

#[test]
// 테스트 · 요약과 상세 프롬프트 분리
fn overview_excludes_saved_prompts() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let schedule = manager.snapshot().unwrap().schedules.remove(0);
    let execution = ExecutionRecord::new(&schedule);
    let id = execution.id.clone();
    manager.state.lock().unwrap().executions.push(execution);

    let overview = serde_json::to_value(manager.overview(20).unwrap()).unwrap();
    assert!(overview["schedules"][0].get("prompt").is_none());
    assert!(overview["executions"][0].get("prompt").is_none());
    assert_eq!(
        manager.schedule_details(&schedule.id).unwrap().input.prompt,
        schedule.input.prompt
    );
    let prompt = manager.execution_prompt(&id).unwrap();
    let value = serde_json::to_value(prompt).unwrap();
    assert_eq!(
        value,
        serde_json::json!({"source": "recorded", "text": schedule.input.prompt})
    );
}

#[test]
// 테스트 · 요약에서 최근 요청 범위만 반환
fn overview_includes_only_requested_execution_records() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let schedule = manager.snapshot().unwrap().schedules.remove(0);
    let mut state = manager.state.lock().unwrap();
    for name in ["이전", "최근", "최신"] {
        let mut execution = ExecutionRecord::new(&schedule);
        execution.name = name.into();
        state.executions.push(execution);
    }
    drop(state);

    let limited = serde_json::to_value(manager.overview(2).unwrap()).unwrap();
    let names: Vec<_> = limited["executions"]
        .as_array()
        .unwrap()
        .iter()
        .map(|record| record["name"].as_str().unwrap())
        .collect();
    assert_eq!(
        (limited["has_more_executions"].as_bool(), names),
        (Some(true), vec!["최근", "최신"])
    );

    let full = serde_json::to_value(manager.overview(20).unwrap()).unwrap();
    assert_eq!(
        (
            full["has_more_executions"].as_bool(),
            full["executions"].as_array().unwrap().len()
        ),
        (Some(false), 3)
    );
}

#[test]
// 테스트 · 늦게 소비한 자동 실행 요청 차단
fn stale_due_job_cannot_start_after_its_grace_period() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let id = {
        let mut state = manager.state.lock().unwrap();
        state.schedules[0].input.scheduled_at = Utc::now() - chrono::Duration::seconds(10);
        state.schedules[0].id.clone()
    };
    assert!(!manager.launch(&id, false).unwrap());
    assert!(manager.snapshot().unwrap().executions.is_empty());
    let outcome = manager.tick(Utc::now(), false).unwrap();
    assert!(outcome.changed);
    assert_eq!(
        manager.snapshot().unwrap().schedules[0].status,
        ScheduleStatus::Missed
    );
}

#[test]
// 테스트 · 이력이 없는 출력 접근 차단
fn output_access_requires_an_execution_record() {
    let (_directory, manager) = setup();
    let id = uuid::Uuid::new_v4().to_string();
    let output = manager.repository.run_path(&id, "output").unwrap();
    std::fs::write(output, "test output").unwrap();
    assert!(manager.execution_output(&id, None).is_err());
    assert!(manager.open_execution_output(&id, true).is_err());
}
#[test]
// 테스트 · worker startup can observe state and cannot overwrite completion
fn worker_startup_can_observe_state_and_cannot_overwrite_completion() {
    let (directory, mut manager) = setup();
    let owner = Arc::new(Mutex::new(std::sync::Weak::<SchedulerManager>::new()));
    let observer = owner.clone();
    Arc::get_mut(&mut manager).unwrap().job_launcher = Arc::new(move |id| {
        let manager = observer.lock().unwrap().upgrade().unwrap();
        assert!(
            manager.state.try_lock().is_ok(),
            "worker startup must not hold state lock"
        );
        let result = RunResult {
            execution_id: id.into(),
            ended_at: Utc::now(),
            desktop_input_sent: false,
            exit_code: Some(0),
            error: None,
        };
        crate::storage::atomic(&manager.repository.run_path(id, "result").unwrap(), &result)
            .unwrap();
        manager.tick(Utc::now(), false).unwrap();
        Ok(())
    });
    *owner.lock().unwrap() = Arc::downgrade(&manager);
    manager.upsert(None, input(directory.path())).unwrap();
    let id = manager.snapshot().unwrap().schedules[0].id.clone();
    manager.launch(&id, true).unwrap();
    assert_eq!(
        manager.snapshot().unwrap().schedules[0].status,
        ScheduleStatus::Completed
    );
    assert!(!manager.tick(Utc::now(), false).unwrap().changed);
}

#[test]
// 테스트 · delete execution preserves schedule and removes saved output
fn delete_execution_preserves_schedule_and_removes_saved_output() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let schedule = manager.snapshot().unwrap().schedules[0].clone();
    let mut execution = ExecutionRecord::new(&schedule);
    execution.status = ExecutionStatus::Completed;
    execution.ended_at = Some(Utc::now());
    let id = execution.id.clone();
    manager
        .edit_state(|state| {
            state.executions.push(execution);
            Ok(())
        })
        .unwrap();
    let output = manager.repository.run_path(&id, "output").unwrap();
    std::fs::write(&output, "saved output").unwrap();
    manager.delete_execution(&id).unwrap();
    assert!(!output.exists());
    assert!(manager.snapshot().unwrap().executions.is_empty());
    assert!(manager.repository.snapshot().unwrap().executions.is_empty());
    assert_eq!(manager.snapshot().unwrap().schedules, vec![schedule]);
}

#[test]
// 테스트 · delete running execution is rejected
fn delete_running_execution_is_rejected() {
    let (directory, manager) = setup();
    manager.upsert(None, input(directory.path())).unwrap();
    let schedule = manager.snapshot().unwrap().schedules[0].clone();
    let execution = ExecutionRecord::new(&schedule);
    let id = execution.id.clone();
    manager
        .edit_state(|state| {
            state.executions.push(execution);
            Ok(())
        })
        .unwrap();
    assert!(manager.delete_execution(&id).is_err());
    assert_eq!(manager.snapshot().unwrap().executions.len(), 1);
}

#[test]
// 테스트 · duplicate names survive restart and actions use ids
fn duplicate_names_survive_restart_and_actions_use_ids() {
    let (directory, manager) = setup();
    let mut first = input(directory.path());
    first.name = "새 예약 작업".into();
    manager.upsert(None, first.clone()).unwrap();
    first.name = " 새 예약 작업 ".into();
    manager.upsert(None, first).unwrap();
    let saved = manager.snapshot().unwrap().schedules[0].clone();
    manager.action(saved.id.clone(), "cancel").unwrap();
    let reopened = SchedulerManager::open(manager.repository.clone()).unwrap();
    let state = reopened.snapshot().unwrap();
    assert_eq!(
        state
            .schedules
            .iter()
            .map(|schedule| schedule.status)
            .collect::<Vec<_>>(),
        vec![ScheduleStatus::Canceled, ScheduleStatus::Pending],
    );
    assert_eq!(state.schedules[0].input.name, state.schedules[1].input.name);
    let second = state.schedules[1].clone();
    let mut renamed = second.input;
    renamed.name = "사용자 이름".into();
    reopened.upsert(Some(second.id), renamed).unwrap();
    assert_eq!(
        reopened.snapshot().unwrap().schedules[0].input.name,
        "새 예약 작업"
    );
}
