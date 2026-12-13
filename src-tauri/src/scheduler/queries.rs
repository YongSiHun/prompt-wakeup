use super::{settings_service::Preferences, SchedulerManager};
use crate::{
    models::{
        ExecutionRecord, ExecutionStatus, Schedule, ScheduleAgent, ScheduleStatus, TargetLabel,
    },
    storage::{output_files, Result},
};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::{path::PathBuf, sync::Arc};

#[derive(Serialize)]
pub struct AppSnapshot {
    schedules: Vec<ScheduleSummary>,
    executions: Vec<ExecutionSummary>,
    has_more_executions: bool,
    settings: Preferences,
    warnings: Vec<String>,
}

#[derive(Serialize)]
struct ScheduleSummary {
    id: String,
    name: String,
    #[serde(flatten)]
    target: TargetLabel,
    #[serde(skip_serializing_if = "Option::is_none")]
    working_directory: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    participants: Vec<TargetLabel>,
    scheduled_at: DateTime<Utc>,
    status: ScheduleStatus,
}

impl From<&Schedule> for ScheduleSummary {
    // 변환 · 예약 목록 항목
    fn from(schedule: &Schedule) -> Self {
        Self {
            id: schedule.id.clone(),
            name: schedule.input.name.clone(),
            target: schedule.input.target.label(),
            working_directory: schedule
                .input
                .target
                .cli()
                .ok()
                .map(|target| target.working_directory.clone()),
            participants: schedule
                .input
                .participants
                .iter()
                .map(ScheduleAgent::label)
                .collect(),
            scheduled_at: schedule.input.scheduled_at,
            status: schedule.status,
        }
    }
}

#[derive(Serialize)]
struct ExecutionSummary {
    id: String,
    name: String,
    #[serde(flatten)]
    target: TargetLabel,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    participants: Vec<TargetLabel>,
    started_at: DateTime<Utc>,
    ended_at: Option<DateTime<Utc>>,
    status: ExecutionStatus,
    exit_code: Option<i32>,
    error: Option<String>,
    can_retry: bool,
}

impl ExecutionSummary {
    // 변환 · 실행 이력 항목
    fn new(execution: &ExecutionRecord, schedules: &[Schedule]) -> Self {
        Self {
            id: execution.id.clone(),
            name: execution.name.clone(),
            target: execution.target.clone(),
            participants: execution.participants.clone(),
            started_at: execution.started_at,
            ended_at: execution.ended_at,
            status: execution.status,
            exit_code: execution.exit_code,
            error: execution.error.clone(),
            can_retry: execution.retryable()
                && schedules
                    .iter()
                    .any(|schedule| schedule.id == execution.schedule_id),
        }
    }
}

#[derive(Serialize)]
#[serde(tag = "source", content = "text", rename_all = "snake_case")]
pub enum SavedPrompt {
    Recorded(Arc<str>),
    Schedule(Arc<str>),
    Unavailable,
}

impl SchedulerManager {
    // 조회 · 예약 요약과 표시 범위의 실행 이력
    pub fn overview(&self, execution_limit: usize) -> Result<AppSnapshot> {
        let state = self.lock()?;
        let start = state.executions.len().saturating_sub(execution_limit);
        Ok(AppSnapshot {
            schedules: state
                .schedules
                .iter()
                .filter(|schedule| {
                    matches!(
                        schedule.status,
                        ScheduleStatus::Pending | ScheduleStatus::Canceled | ScheduleStatus::Missed
                    )
                })
                .map(ScheduleSummary::from)
                .collect(),
            executions: state.executions[start..]
                .iter()
                .map(|execution| ExecutionSummary::new(execution, &state.schedules))
                .collect(),
            has_more_executions: start > 0,
            settings: Preferences::from(&state.settings),
            warnings: state.warnings.clone(),
        })
    }

    // 조회 · 대기 예약의 전체 입력
    pub fn schedule_details(&self, id: &str) -> Result<Schedule> {
        let state = self.lock()?;
        state
            .schedules
            .iter()
            .find(|schedule| schedule.id == id && schedule.status == ScheduleStatus::Pending)
            .cloned()
            .ok_or_else(|| "대기 중인 예약을 찾을 수 없습니다.".into())
    }

    // 조회 · 저장된 프롬프트와 이전 이력 처리
    pub fn execution_prompt(&self, id: &str) -> Result<SavedPrompt> {
        let state = self.lock()?;
        let execution = state
            .executions
            .iter()
            .find(|execution| execution.id == id)
            .ok_or("실행 기록을 찾을 수 없습니다.")?;
        if let Some(prompt) = &execution.prompt {
            return Ok(SavedPrompt::Recorded(prompt.clone()));
        }
        Ok(state
            .schedules
            .iter()
            .find(|schedule| schedule.id == execution.schedule_id)
            .map_or(SavedPrompt::Unavailable, |schedule| {
                SavedPrompt::Schedule(schedule.input.prompt.clone())
            }))
    }

    // 조회 · 선택한 이력의 출력 미리보기
    pub fn execution_output(
        &self,
        id: &str,
        revision: Option<&str>,
    ) -> Result<output_files::OutputPreview> {
        output_files::read_preview(&self.output_path(id)?, revision)
    }

    // OS · 선택한 이력의 출력 열기
    pub fn open_execution_output(&self, id: &str, folder: bool) -> Result<()> {
        output_files::open(&self.output_path(id)?, folder)
    }

    // 보안 · 실행 이력에 연결된 출력 경로
    fn output_path(&self, id: &str) -> Result<PathBuf> {
        let exists = self
            .lock()?
            .executions
            .iter()
            .any(|execution| execution.id == id);
        crate::security::require(exists, "실행 기록을 찾을 수 없습니다.")?;
        self.repository.run_path(id, "output")
    }
}
