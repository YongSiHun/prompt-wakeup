mod poll;
mod queries;
mod reconciliation;
mod schedule_service;
mod settings_service;
use crate::{
    ai_cli,
    execution::{launcher, ExecutionService},
    models::*,
    security::require,
    storage::{Result, StorageRepository},
};
use chrono::{DateTime, Utc};
use poll::PollPlan;
pub use poll::TickOutcome;
pub use queries::{AppSnapshot, SavedPrompt};
use schedule_service::ScheduleService;
pub use settings_service::Preferences;
use settings_service::SettingsService;
use std::path::Path;
use std::sync::{
    atomic::{AtomicBool, AtomicI64, Ordering},
    Arc, Mutex, MutexGuard,
};

type JobLaunch = dyn Fn(&str) -> Result<()> + Send + Sync;
pub struct SchedulerManager {
    repository: StorageRepository,
    state: Mutex<Snapshot>,
    stopping: AtomicBool,
    dirty: AtomicBool,
    job_launcher: Arc<JobLaunch>,
    probe_interval: AtomicI64,
    retention_interval: AtomicI64,
}
impl SchedulerManager {
    // 초기화 · 예약 복구와 저장 상태 준비
    pub fn open(repository: StorageRepository) -> Result<Arc<Self>> {
        let original = repository.snapshot()?;
        SettingsService::validate(&original.settings)?;
        let mut state = original.clone();
        poll::recover(&mut state, Utc::now());
        retire_desktop_schedules(&mut state);
        repository.save_changes(&original, &state)?;
        repository.key(true)?;
        Ok(Arc::new(Self {
            repository,
            state: Mutex::new(state),
            stopping: AtomicBool::new(false),
            dirty: AtomicBool::new(false),
            job_launcher: Arc::new(launcher::launch),
            probe_interval: AtomicI64::new(i64::MIN),
            retention_interval: AtomicI64::new(i64::MIN),
        }))
    }
    // 상태 · 공유 잠금
    fn lock(&self) -> Result<MutexGuard<'_, Snapshot>> {
        self.state
            .lock()
            .map_err(|_| "예약 상태에 접근할 수 없습니다.".into())
    }
    #[cfg(test)]
    // 테스트 · 전체 상태 복제
    fn snapshot(&self) -> Result<Snapshot> {
        Ok(self.lock()?.clone())
    }
    // 조회 · 현재 환경 설정 복제
    fn current_settings(&self) -> Result<Settings> {
        Ok(self.lock()?.settings.clone())
    }
    // 상태 · 종료 요청 여부
    pub fn is_stopping(&self) -> bool {
        self.stopping.load(Ordering::SeqCst)
    }
    // 상태 · 저장 성공 후 변경 반영
    fn edit_state(&self, edit: impl FnOnce(&mut Snapshot) -> Result<()>) -> Result<()> {
        let mut guard = self.lock()?;
        let mut next = guard.clone();
        edit(&mut next)?;
        self.persist(&guard, &next)?;
        *guard = next;
        Ok(())
    }
    // 상태 · ID별 예약 저장
    pub fn upsert(&self, id: Option<String>, input: ScheduleInput) -> Result<()> {
        ScheduleService::validate(&input)?;
        self.edit_state(|state| {
            let target = input.target.cli()?;
            ai_cli::validate_identity(target.cli, &target.cli_path)?;
            ScheduleService::upsert(state, id, input)
        })
    }
    // 상태 · 예약 동작 분기
    pub fn action(&self, id: String, action: &str) -> Result<()> {
        if action == "run" {
            return self.launch(&id, true).map(|_| ());
        }
        self.edit_state(|state| ScheduleService::action(state, &id, action))
    }
    // IPC · 완료 이력·출력 삭제
    pub fn delete_execution(&self, id: &str) -> Result<()> {
        self.edit_state(|state| {
            let execution = find_execution(state, id)?;
            require(
                execution.ended_at.is_some(),
                "실행이 끝난 후 삭제할 수 있습니다.",
            )?;
            state.executions.retain(|execution| execution.id != id);
            Ok(())
        })?;
        self.repository.remove_run(id);
        Ok(())
    }
    // 설정 · 사용자 환경 설정 갱신
    pub fn settings(&self, settings: Preferences) -> Result<()> {
        self.update_settings(|previous| SettingsService::update(previous, settings))
    }

    // CLI · 현재 설정 기준 실행 파일 검색
    pub fn detect_clis(&self) -> Result<Vec<CliInfo>> {
        Ok(ai_cli::detect(
            &self.repository.root,
            &self.current_settings()?,
        ))
    }

    // CLI · 검증된 연결 경로 저장
    pub fn register_cli(&self, kind: CliKind, path: String) -> Result<CliInfo> {
        let root = &self.repository.root;
        let _operation = ai_cli::lock_installation(root, kind)?;
        self.save_cli_connection(ai_cli::inspect(kind, path), false)
    }

    pub fn install_cli(&self, kind: CliKind, make_default: bool) -> Result<CliInfo> {
        let root = &self.repository.root;
        let _operation = ai_cli::lock_installation(root, kind)?;
        let mut settings = self.current_settings()?;
        let mut existing = ai_cli::detect_one(kind, &settings);
        if !existing.available && settings.custom_cli_paths.remove(kind.name()).is_some() {
            existing = ai_cli::detect_one(kind, &settings);
        }
        let info = if existing.available {
            existing
        } else {
            ai_cli::install_cli(root, kind)?
        };
        self.save_cli_connection(info, make_default)
    }

    pub fn uninstall_cli(&self, kind: CliKind) -> Result<CliInfo> {
        let root = &self.repository.root;
        let _operation = ai_cli::lock_installation(root, kind)?;
        let prefix = ai_cli::installation_prefix(root, kind);
        let mut state = self.lock()?;
        require(
            !state.schedules.iter().any(|schedule| uses_installation(schedule, &prefix)),
            "이 CLI를 사용하는 예약이 있습니다. 예약의 에이전트를 변경하거나 실행이 끝난 뒤 다시 시도하세요.",
        )?;
        let mut settings = state.settings.clone();
        forget_removed_cli(&mut settings, kind, &prefix);
        let removed = ai_cli::uninstall(root, kind, || {
            if settings != state.settings {
                self.repository.save("settings.json", &settings)?;
                state.settings = settings.clone();
            }
            Ok(())
        })?;
        drop(state);
        drop(removed);
        Ok(ai_cli::with_installation(
            root,
            ai_cli::detect_one(kind, &settings),
        ))
    }

    fn save_cli_connection(&self, info: CliInfo, make_default: bool) -> Result<CliInfo> {
        if let Some(error) = &info.validation_error {
            return Err(error.clone());
        }
        self.update_settings(|previous| {
            let mut settings = previous.clone();
            settings
                .custom_cli_paths
                .insert(info.kind.name().into(), info.executable_path.clone());
            if make_default {
                settings.default_cli = Some(info.kind);
            }
            Ok(settings)
        })?;
        Ok(ai_cli::with_installation(&self.repository.root, info))
    }

    // 설정 · 기존 상태를 기준으로 변경 저장
    fn update_settings(&self, update: impl FnOnce(&Settings) -> Result<Settings>) -> Result<()> {
        let mut state = self.lock()?;
        let next = update(&state.settings)?;
        if next != state.settings {
            self.repository.save("settings.json", &next)?;
            state.settings = next;
        }
        Ok(())
    }
    // 실행 · 예약 선점 후 작업 프로세스 시작
    pub fn launch(&self, id: &str, manual: bool) -> Result<bool> {
        let Some((schedule, execution_id)) = self.claim(id, manual)? else {
            return Ok(false);
        };
        // Starting a process outside the lock lets the scheduler observe quick completions.
        let result = ExecutionService::prepare(&self.repository, &schedule, &execution_id)
            .and_then(|_| (self.job_launcher)(&execution_id));
        self.finish_launch(id, &execution_id, &result)?;
        result.map(|()| true)
    }

    // 실행 · 예약 선점과 이력 저장
    fn claim(&self, id: &str, manual: bool) -> Result<Option<(Schedule, String)>> {
        let mut guard = self.lock()?;
        let Some(index) = ScheduleService::launch_candidate(&guard, id, manual)? else {
            return Ok(None);
        };
        let mut next = guard.clone();
        let schedule = &mut next.schedules[index];
        schedule.input.target.cli()?;
        let selected = schedule.clone();
        schedule.status = ScheduleStatus::Launching;
        let execution = ExecutionRecord::new(&selected);
        let execution_id = execution.id.clone();
        next.executions.push(execution);
        if let Err(error) = self.persist(&guard, &next) {
            record_save_failure(&mut next, id, &execution_id, &error)?;
            *guard = next;
            return Err(error);
        }
        *guard = next;
        Ok(Some((selected, execution_id)))
    }
    // 상태 · 래퍼 시작 결과 반영
    fn finish_launch(&self, id: &str, execution_id: &str, result: &Result<()>) -> Result<()> {
        let mut guard = self.lock()?;
        let mut next = guard.clone();
        let execution = find_execution(&mut next, execution_id)?;
        if !execution.active() {
            return Ok(());
        }
        set_launch_result(execution, result);
        let status = execution.schedule_status();
        ScheduleService::find(&mut next, id)?.status = status;
        remove_failed_ticket(&self.repository, execution_id, result);
        let saved = self.persist(&guard, &next);
        *guard = next;
        saved
    }
    // 상태 · 예약 감시·만료 정리
    pub fn tick(&self, now: DateTime<Utc>, gap: bool) -> Result<TickOutcome> {
        let mut guard = self.lock()?;
        let probe = interval_changed(&self.probe_interval, now.timestamp().div_euclid(5));
        let maintain = interval_changed(&self.retention_interval, now.timestamp().div_euclid(60));
        let plan = PollPlan::build(&self.repository, &guard, now, gap, probe, maintain);
        let outcome = plan.outcome();
        if plan.changed() {
            let mut next = guard.clone();
            plan.apply(&mut next);
            self.persist(&guard, &next)?;
            *guard = next;
        }
        drop(guard);
        plan.expired
            .iter()
            .for_each(|id| self.repository.remove_run(id));
        Ok(outcome)
    }
    // 상태 · 대기 중인 저장과 예약 감시 종료
    pub fn stop(&self) -> Result<()> {
        let mut state = self.lock()?;
        if self.dirty.load(Ordering::Relaxed) {
            self.save(&state)?;
            self.dirty.store(false, Ordering::Relaxed);
        }
        state.active = false;
        self.stopping.store(true, Ordering::SeqCst);
        Ok(())
    }

    // A partial save is retried from the in-memory state on the next write or exit.
    fn persist(&self, previous: &Snapshot, next: &Snapshot) -> Result<()> {
        let saved = if self.dirty.load(Ordering::Relaxed) {
            self.save(next)
        } else {
            self.repository.save_changes(previous, next)
        };
        self.dirty.store(saved.is_err(), Ordering::Relaxed);
        saved
    }

    // I/O · 예약, 이력 및 설정 전체 저장
    fn save(&self, state: &Snapshot) -> Result<()> {
        self.repository.save("executions.json", &state.executions)?;
        self.repository.save("schedules.json", &state.schedules)?;
        self.repository.save("settings.json", &state.settings)
    }
}
// 상태 · 업데이트 이전에 만든 대기 예약을 취소합니다.
fn retire_desktop_schedules(state: &mut Snapshot) {
    let mut canceled = 0;
    for schedule in state.schedules.iter_mut().filter(|schedule| {
        schedule.status == ScheduleStatus::Pending && schedule.input.target.cli().is_err()
    }) {
        schedule.status = ScheduleStatus::Canceled;
        canceled += 1;
    }
    if canceled > 0 {
        state.warnings.push(format!(
            "앱 업데이트로 데스크톱 앱 예약 {canceled}개를 취소했습니다. 같은 작업을 계속하려면 CLI로 새 예약을 만드세요."
        ));
    }
}

fn uses_installation(schedule: &Schedule, prefix: &Path) -> bool {
    if schedule.status != ScheduleStatus::Pending && !schedule.status.is_running() {
        return false;
    }
    schedule
        .input
        .target
        .cli()
        .is_ok_and(|target| is_inside_installation(&target.cli_path, prefix))
}

fn is_inside_installation(path: &str, prefix: &Path) -> bool {
    let path = Path::new(path);
    path.starts_with(prefix)
        || path.canonicalize().is_ok_and(|actual| {
            prefix
                .canonicalize()
                .is_ok_and(|folder| actual.starts_with(folder))
        })
}

fn forget_removed_cli(settings: &mut Settings, kind: CliKind, prefix: &Path) {
    if settings
        .custom_cli_paths
        .get(kind.name())
        .is_some_and(|path| is_inside_installation(path, prefix))
    {
        settings.custom_cli_paths.remove(kind.name());
        if settings.default_cli == Some(kind) {
            settings.default_cli = None;
        }
    }
}

// 상태 · 주기 변경 감지
fn interval_changed(interval: &AtomicI64, next: i64) -> bool {
    interval.swap(next, Ordering::Relaxed) != next
}
// 조회 · ID별 실행 기록
fn find_execution<'a>(state: &'a mut Snapshot, id: &str) -> Result<&'a mut ExecutionRecord> {
    state
        .executions
        .iter_mut()
        .find(|execution| execution.id == id)
        .ok_or_else(|| "실행 기록을 찾을 수 없습니다.".into())
}
// 상태 · 실행 전 저장 실패 보존
fn record_save_failure(
    state: &mut Snapshot,
    id: &str,
    execution_id: &str,
    error: &str,
) -> Result<()> {
    ScheduleService::find(state, id)?.status = ScheduleStatus::Failed;
    let execution = find_execution(state, execution_id)?;
    execution.status = ExecutionStatus::Failed;
    execution.ended_at = Some(Utc::now());
    execution.error = Some(format!(
        "예약 상태를 저장하지 못해 실행이 중단됐습니다. {error}"
    ));
    let warning = "변경 사항을 저장하지 못했습니다. 디스크 공간과 데이터 폴더 권한을 확인하세요.";
    if !state.warnings.iter().any(|message| message == warning) {
        state.warnings.push(warning.into());
    }
    Ok(())
}
// 상태 · 실행 시작·실패 반영
fn set_launch_result(execution: &mut ExecutionRecord, result: &Result<()>) {
    match result {
        Ok(()) => execution.status = ExecutionStatus::Launched,
        Err(error) => {
            execution.status = ExecutionStatus::Failed;
            execution.ended_at = Some(Utc::now());
            execution.error = Some(error.clone());
        }
    }
}
// 실행 · 실패 요청 정리
fn remove_failed_ticket(repository: &StorageRepository, id: &str, result: &Result<()>) {
    if result.is_err() {
        repository.remove_run_file(id, "ticket");
    }
}
#[cfg(test)]
mod tests;
