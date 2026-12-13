pub mod launcher;
mod orchestration;
mod process;
pub mod process_probe;
mod ticket;
use crate::{
    ai_cli::LaunchMode,
    models::*,
    security::{require, SecurityValidator},
    storage::{atomic, err, Result, StorageRepository},
};
use chrono::Utc;
use std::{
    fs::{File, OpenOptions},
    io::{Read, Write},
    path::Path,
};

pub struct ExecutionService;
impl ExecutionService {
    // 실행 · 서명된 요청 준비
    pub fn prepare(
        repository: &StorageRepository,
        schedule: &Schedule,
        id: &str,
        settings: &Settings,
    ) -> Result<()> {
        ticket::prepare(repository, schedule, id, settings)
    }
    // I/O · 실행 결과·ID 확인
    pub fn result(repository: &StorageRepository, id: &str) -> Result<Option<RunResult>> {
        let Some(bytes) = repository.read_run_file(id, "result", 64 * 1024)? else {
            return Ok(None);
        };
        let result: RunResult = serde_json::from_slice(&bytes).map_err(err)?;
        require(
            result.execution_id == id,
            "이 작업의 실행 결과를 확인할 수 없습니다.",
        )?;
        Ok(Some(result))
    }
}
// 실행 · 예약 작업 래퍼
pub fn run_job(id: &str) -> Result<()> {
    run_job_at(&StorageRepository::for_worker()?, id)
}
// 실행 · 결과·출력 보존
fn run_job_at(repository: &StorageRepository, id: &str) -> Result<()> {
    let ticket = ticket::read(repository, id)?;
    ticket::claim(repository, id)?;
    let result = capture_job(repository, id, &ticket.schedule);
    atomic(&repository.run_path(id, "result")?, &result)?;
    repository.remove_run_file(id, "ticket");
    Ok(())
}
// 실행 · 출력 파일 열기와 종료 결과 생성
fn capture_job(repository: &StorageRepository, id: &str, input: &ScheduleInput) -> RunResult {
    let output = repository.run_path(id, "output").and_then(|path| {
        OpenOptions::new()
            .create_new(true)
            .append(true)
            .open(path)
            .map_err(err)
    });
    match output {
        Ok(file) => capture_output(&file, id, input, &repository.root),
        Err(error) => execution_result(id, Err(format!("결과 파일을 만들 수 없습니다. {error}"))),
    }
}

// I/O · 종료 정보 기록과 출력 동기화
fn capture_output(output: &File, id: &str, input: &ScheduleInput, scratch: &Path) -> RunResult {
    let mut result = execution_result(id, execute(input, output, scratch));
    let status = result.error.as_deref().unwrap_or("정상 종료");
    if let Err(error) =
        writeln!(&*output, "\nPromptWakeup · {status}").and_then(|_| output.sync_all())
    {
        result.error = Some(format!("결과를 저장하지 못했습니다. {}", err(error)));
    }
    result
}

fn execute(input: &ScheduleInput, output: &File, scratch: &Path) -> Result<Option<i32>> {
    SecurityValidator::input(input, false)?;
    if !input.participants.is_empty() {
        return orchestration::execute(input, output, scratch);
    }
    let target = input.target.cli()?;
    let workspace = workspace_context(target)?;
    process::execute(
        target,
        LaunchMode::Task,
        workspace.as_bytes().chain(input.prompt.as_bytes()),
        output,
        None,
        scratch,
    )
}

fn workspace_context(target: &CliTarget) -> Result<String> {
    if target.additional_directories.is_empty() {
        return Ok(String::new());
    }
    let folders = serde_json::to_string(&target.additional_directories).map_err(err)?;
    Ok(format!(
        "Additional working directories for this task: {folders}\n\n"
    ))
}

// 변환 · 실행 결과 기록
fn execution_result(id: &str, outcome: Result<Option<i32>>) -> RunResult {
    let (exit_code, error) = match outcome {
        Ok(code) => (code, cli_error(code)),
        Err(error) => (None, Some(error)),
    };
    RunResult {
        execution_id: id.into(),
        ended_at: Utc::now(),
        exit_code,
        error,
        desktop_input_sent: false,
    }
}
// CLI · 비정상 종료 안내
fn cli_error(code: Option<i32>) -> Option<String> {
    match code {
        Some(0) => None,
        Some(_) => Some("AI 에이전트 실행 중 오류가 발생했습니다. 실행 결과를 확인하세요.".into()),
        None => Some("AI 에이전트가 중단됐습니다. 실행 결과를 확인하세요.".into()),
    }
}
#[cfg(test)]
mod tests;
