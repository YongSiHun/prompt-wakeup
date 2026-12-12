use crate::{
    execution::{process_probe, ExecutionService},
    models::*,
    storage::StorageRepository,
};
use chrono::{DateTime, Duration, Utc};

// I/O · 결과 파일·프로세스 관찰
pub fn observe(
    repository: &StorageRepository,
    execution: &ExecutionRecord,
    now: DateTime<Utc>,
    probe: bool,
) -> Option<ExecutionRecord> {
    if let Some(result) = read_result(repository, execution, now) {
        return Some(result);
    }
    let lost = probe_claim(repository, execution, now, probe)?;
    // 래퍼가 종료 직전에 저장한 결과를 다시 확인한다.
    read_result(repository, execution, now).or(Some(lost))
}

// 조회 · 저장된 실행 결과를 상태로 변환
fn read_result(
    repository: &StorageRepository,
    execution: &ExecutionRecord,
    now: DateTime<Utc>,
) -> Option<ExecutionRecord> {
    match ExecutionService::result(repository, &execution.id) {
        Ok(result) => result.map(|result| completed(execution, result)),
        Err(error) => Some(unknown(
            execution,
            now,
            format!("실행 결과 파일을 읽을 수 없습니다. {error}"),
        )),
    }
}
// 상태 · 실제 종료 결과 반영
fn completed(original: &ExecutionRecord, result: RunResult) -> ExecutionRecord {
    let mut execution = original.clone();
    let success = result.exit_code == Some(0) && result.error.is_none();
    execution.status = if success {
        ExecutionStatus::Completed
    } else {
        ExecutionStatus::Failed
    };
    execution.exit_code = result.exit_code;
    execution.ended_at = Some(result.ended_at);
    execution.error = result.error;
    execution
}
// 상태 · 추적 실패 기록
fn unknown(original: &ExecutionRecord, now: DateTime<Utc>, error: String) -> ExecutionRecord {
    let mut execution = original.clone();
    execution.mark_unknown(now, error);
    execution
}
// 실행 · 래퍼 시작·PID 확인
fn probe_claim(
    repository: &StorageRepository,
    execution: &ExecutionRecord,
    now: DateTime<Utc>,
    probe: bool,
) -> Option<ExecutionRecord> {
    if !probe {
        return None;
    }
    let claim = repository.read_run_file(&execution.id, "claim", 128).ok()?;
    let pid = claim
        .as_deref()
        .and_then(|bytes| std::str::from_utf8(bytes).ok())
        .and_then(|text| text.trim().parse::<u32>().ok());
    match pid {
        Some(pid) => lost_process(execution, now, pid),
        None => expired_claim(repository, execution, now),
    }
}
// 실행 · 결과 없는 래퍼 종료 기록
fn lost_process(
    execution: &ExecutionRecord,
    now: DateTime<Utc>,
    pid: u32,
) -> Option<ExecutionRecord> {
    (!process_probe::alive(pid)).then(|| {
        unknown(
            execution,
            now,
            "작업 프로세스가 실행 결과를 남기지 않고 종료됐습니다. 저장된 출력을 확인해 주세요."
                .into(),
        )
    })
}
// 실행 · 시작 시간 초과 처리
fn expired_claim(
    repository: &StorageRepository,
    execution: &ExecutionRecord,
    now: DateTime<Utc>,
) -> Option<ExecutionRecord> {
    if now <= execution.started_at + Duration::minutes(10) {
        return None;
    }
    repository.remove_run_file(&execution.id, "ticket");
    Some(unknown(
        execution,
        now,
        "작업 프로세스가 시작됐는지 확인할 수 없습니다.".into(),
    ))
}
