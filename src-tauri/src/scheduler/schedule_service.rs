use crate::{
    models::*,
    security::{require, SecurityValidator},
    storage::Result,
};
use chrono::{DateTime, Duration, Utc};
use std::collections::HashSet;
pub struct ScheduleService;
impl ScheduleService {
    // 검증 · 입력 정책
    pub fn validate(input: &ScheduleInput) -> Result<()> {
        SecurityValidator::input(input, true)?;
        let mut checked = HashSet::new();
        for agent in input.agents()? {
            if matches!(agent.cli, AgentId::BuiltIn(_)) && checked.insert(&agent.cli_path) {
                crate::ai_cli::version(&agent.cli_path)
                    .map_err(|error| format!("{} · {error}", agent.label().name()))?;
            }
        }
        Ok(())
    }
    // 상태 · ID별 예약 저장
    pub fn upsert(
        state: &mut Snapshot,
        id: Option<String>,
        mut input: ScheduleInput,
    ) -> Result<()> {
        input.name = input.name.trim().to_owned();
        if input.name.is_empty() {
            input.name = "새 예약 작업".into();
        }
        require(
            input.scheduled_at > Utc::now(),
            "지금보다 늦은 시간으로 예약하세요.",
        )?;
        match id {
            Some(id) => Self::update(state, &id, input),
            None => {
                state.schedules.push(Schedule {
                    id: uuid::Uuid::new_v4().to_string(),
                    input,
                    status: ScheduleStatus::Pending,
                    cancellation_recorded: false,
                });
                Ok(())
            }
        }
    }
    // 상태 · 대기 예약 수정
    fn update(state: &mut Snapshot, id: &str, input: ScheduleInput) -> Result<()> {
        let schedule = Self::find(state, id)?;
        require(
            schedule.status == ScheduleStatus::Pending,
            "대기 중인 예약만 수정할 수 있습니다.",
        )?;
        schedule.input = input;
        Ok(())
    }
    // 조회 · 이름·ID 검색
    pub fn find<'a>(state: &'a mut Snapshot, id: &str) -> Result<&'a mut Schedule> {
        state
            .schedules
            .iter_mut()
            .find(|schedule| schedule.id == id)
            .ok_or_else(|| "예약을 찾을 수 없습니다.".into())
    }
    // 상태 · 예약 동작 분기
    pub fn action(state: &mut Snapshot, id: &str, action: &str) -> Result<()> {
        let schedule = Self::find(state, id)?;
        require(
            !schedule.status.is_running(),
            "실행 중인 작업은 변경할 수 없습니다.",
        )?;
        match action {
            "cancel" => {
                Self::cancel(schedule)?;
                if let Some(record) = Self::record_cancellation(schedule, Utc::now()) {
                    state.executions.push(record);
                }
                Ok(())
            }
            "delete" => {
                state.schedules.retain(|schedule| schedule.id != id);
                Ok(())
            }
            _ => Err("지원하지 않는 예약 동작입니다.".into()),
        }
    }
    // 상태 · 대기 예약 취소
    fn cancel(schedule: &mut Schedule) -> Result<()> {
        require(
            schedule.status == ScheduleStatus::Pending,
            "대기 중인 예약만 취소할 수 있습니다.",
        )?;
        schedule.status = ScheduleStatus::Canceled;
        Ok(())
    }
    pub fn record_cancellations(state: &mut Snapshot, now: DateTime<Utc>) {
        let recorded: HashSet<_> = state
            .executions
            .iter()
            .filter(|execution| execution.status == ExecutionStatus::Canceled)
            .map(|execution| execution.schedule_id.as_str())
            .collect();
        let new_records: Vec<_> = state
            .schedules
            .iter_mut()
            .filter_map(|schedule| {
                let record = Self::record_cancellation(schedule, now)?;
                (!recorded.contains(schedule.id.as_str())).then_some(record)
            })
            .collect();
        state.executions.extend(new_records);
    }

    fn record_cancellation(schedule: &mut Schedule, now: DateTime<Utc>) -> Option<ExecutionRecord> {
        if schedule.status != ScheduleStatus::Canceled
            || schedule.cancellation_recorded
            || !matches!(schedule.input.target, ScheduleTarget::Cli(_))
        {
            return None;
        }
        schedule.cancellation_recorded = true;
        Some(ExecutionRecord::canceled(schedule, now))
    }

    // A poll may have queued an ID just before the user modified or canceled it.
    pub fn launch_candidate(state: &Snapshot, id: &str, manual: bool) -> Result<Option<usize>> {
        let index = state
            .schedules
            .iter()
            .position(|schedule| schedule.id == id);
        if !manual {
            return Ok(index.filter(|&index| {
                let schedule = &state.schedules[index];
                let now = Utc::now();
                state.active && Self::is_due(schedule, now) && Self::is_on_time(schedule, now)
            }));
        }
        require(state.active, "앱을 종료하는 중입니다.")?;
        let index = index.ok_or("예약을 찾을 수 없습니다.")?;
        require(
            state.schedules[index].status == ScheduleStatus::Pending,
            "대기 중인 예약만 실행할 수 있습니다.",
        )?;
        Ok(Some(index))
    }
    // 상태 · 실행 시각 도달 여부
    pub fn is_due(schedule: &Schedule, now: DateTime<Utc>) -> bool {
        schedule.status == ScheduleStatus::Pending && schedule.input.scheduled_at <= now
    }

    // 예약 · 자동 실행 허용 시간 확인
    pub fn is_on_time(schedule: &Schedule, now: DateTime<Utc>) -> bool {
        now - schedule.input.scheduled_at <= Duration::seconds(5)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 테스트 · empty snapshot
    fn empty_snapshot() -> Snapshot {
        Snapshot {
            schedules: Vec::new(),
            executions: Vec::new(),
            settings: Settings::default(),
            active: true,
            warnings: Vec::new(),
        }
    }

    #[test]
    // 테스트 · duplicate names are allowed with distinct ids
    fn duplicate_names_are_allowed_with_distinct_ids() {
        let directory = tempfile::tempdir().unwrap();
        let mut state = empty_snapshot();
        let mut input = crate::test_support::input(directory.path());
        input.name = " ".into();
        ScheduleService::validate(&input).unwrap();
        ScheduleService::upsert(&mut state, None, input.clone()).unwrap();
        input.name = " 새 예약 작업 ".into();
        ScheduleService::upsert(&mut state, None, input.clone()).unwrap();
        assert_eq!(state.schedules[0].input.name, "새 예약 작업");
        assert_eq!(state.schedules[1].input.name, "새 예약 작업");
        assert_ne!(state.schedules[0].id, state.schedules[1].id);
        let id = state.schedules[1].id.clone();
        ScheduleService::upsert(&mut state, Some(id), input).unwrap();
    }
}
