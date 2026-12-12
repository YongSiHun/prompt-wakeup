pub mod launcher;
mod process;
pub mod process_probe;
mod ticket;
use crate::{
    models::*,
    security::{require, SecurityValidator},
    storage::{atomic, err, Result, StorageRepository},
};
use chrono::Utc;
use std::{
    fs::{File, OpenOptions},
    io::Write,
};

pub struct ExecutionService;
impl ExecutionService {
    // 실행 · 서명된 요청 준비
    pub fn prepare(repository: &StorageRepository, schedule: &Schedule, id: &str) -> Result<()> {
        ticket::prepare(repository, schedule, id)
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
            .write(true)
            .open(path)
            .map_err(err)
    });
    match output {
        Ok(file) => capture_output(repository, &file, id, input),
        Err(error) => execution_result(id, Err(format!("결과 파일을 만들 수 없습니다. {error}"))),
    }
}

// I/O · 종료 정보 기록과 출력 동기화
fn capture_output(
    repository: &StorageRepository,
    output: &File,
    id: &str,
    input: &ScheduleInput,
) -> RunResult {
    let mut result = execution_result(id, execute(repository, input, output));
    let message = if result.desktop_input_sent {
        "대상 앱에 요청 내용을 전달했습니다. 응답은 해당 앱에서 확인하세요."
    } else {
        "정상 종료"
    };
    let status = result.error.as_deref().unwrap_or(message);
    if let Err(error) =
        writeln!(&*output, "\nPromptWakeup · {status}").and_then(|_| output.sync_all())
    {
        result.error = Some(format!("결과를 저장하지 못했습니다. {}", err(error)));
    }
    result
}

enum JobOutcome {
    CliExit(Option<i32>),
    DesktopInput,
}

fn execute(
    repository: &StorageRepository,
    input: &ScheduleInput,
    output: &File,
) -> Result<JobOutcome> {
    SecurityValidator::input(input, false)?;
    match &input.target {
        ScheduleTarget::Cli {
            cli,
            cli_path,
            working_directory,
        } => {
            let plan = crate::ai_cli::plan(*cli, cli_path, working_directory);
            process::execute(plan, &input.prompt, output).map(JobOutcome::CliExit)
        }
        ScheduleTarget::Desktop { desktop } => {
            crate::desktop_app::deliver(&repository.root, &desktop.app, &input.prompt)?;
            Ok(JobOutcome::DesktopInput)
        }
    }
}

// 변환 · 실행 결과 기록
fn execution_result(id: &str, outcome: Result<JobOutcome>) -> RunResult {
    let (exit_code, error, desktop_input_sent) = match outcome {
        Ok(JobOutcome::CliExit(code)) => (code, cli_error(code), false),
        Ok(JobOutcome::DesktopInput) => (None, None, true),
        Err(error) => (None, Some(error), false),
    };
    RunResult {
        execution_id: id.into(),
        ended_at: Utc::now(),
        exit_code,
        error,
        desktop_input_sent,
    }
}
// CLI · 비정상 종료 안내
fn cli_error(code: Option<i32>) -> Option<String> {
    (code != Some(0))
        .then(|| "AI 에이전트가 작업을 끝내지 못했습니다. 실행 결과를 확인하세요.".into())
}
#[cfg(test)]
mod tests;
