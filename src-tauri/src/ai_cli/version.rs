use super::command;
use crate::{
    security::require,
    storage::{err, Result},
};
use std::{
    io::Read,
    path::Path,
    process::{Child, Command, ExitStatus, Stdio},
    time::{Duration, Instant},
};

const VERSION_TIMEOUT: Duration = Duration::from_secs(5);

// CLI · 제한 시간 내 버전 조회
pub fn version(path: &str) -> Result<String> {
    let (status, version) = probe(path, &["--version"], false, None)?;
    require(
        status.success(),
        "파일을 확인할 수 없습니다. 설치한 CLI 에이전트의 실행 파일을 다시 선택하세요.",
    )?;
    Ok(version)
}

pub(super) fn probe(
    path: &str,
    args: &[&str],
    capture_stderr: bool,
    directory: Option<&Path>,
) -> Result<(ExitStatus, String)> {
    let started = Instant::now();
    let args: Vec<_> = args.iter().map(|arg| (*arg).to_owned()).collect();
    let mut command = command(path, &args)?;
    if let Some(directory) = directory {
        command.current_dir(directory);
    }
    let (stdout, stderr) = if capture_stderr {
        (Stdio::null(), Stdio::piped())
    } else {
        (Stdio::piped(), Stdio::null())
    };
    command.stdin(Stdio::null()).stdout(stdout).stderr(stderr);
    hide_console(&mut command);
    let mut child = command.spawn().map_err(err)?;
    let (sender, output) = std::sync::mpsc::channel();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    // Drain the selected stream while waiting so a full pipe cannot block the CLI.
    std::thread::spawn(move || {
        let read = match (stdout, stderr) {
            (Some(stream), _) => read_probe_output(stream),
            (_, Some(stream)) => read_probe_output(stream),
            _ => Err("CLI 에이전트의 상태를 읽을 수 없습니다.".into()),
        };
        let _ = sender.send(read);
    });
    let status = wait_for_version(&mut child)?;
    let text = output
        .recv_timeout(VERSION_TIMEOUT.saturating_sub(started.elapsed()))
        .map_err(|_| "CLI 에이전트의 상태를 제시간에 읽지 못했습니다. 다시 시도하세요.")??;
    Ok((status, text))
}
// I/O · 버전 출력 제한·파이프 배출
fn read_probe_output(mut stdout: impl Read) -> Result<String> {
    let mut preview = Vec::new();
    (&mut stdout)
        .take(4096)
        .read_to_end(&mut preview)
        .map_err(err)?;
    std::io::copy(&mut stdout, &mut std::io::sink()).map_err(err)?;
    Ok(String::from_utf8_lossy(&preview).trim().into())
}
// CLI · 종료·시간 초과 감시
fn wait_for_version(child: &mut Child) -> Result<ExitStatus> {
    let start = Instant::now();
    loop {
        if let Some(status) = child.try_wait().map_err(err)? {
            return Ok(status);
        }
        if start.elapsed() >= VERSION_TIMEOUT {
            return version_timeout(child);
        }
        std::thread::sleep(Duration::from_millis(40));
    }
}
// CLI · 시간 초과 프로세스 정리
fn version_timeout(child: &mut Child) -> Result<ExitStatus> {
    let _ = child.kill();
    let _ = child.wait();
    Err("CLI 에이전트를 확인하는 데 시간이 너무 오래 걸렸습니다. 다시 시도하세요.".into())
}
#[cfg(windows)]
// OS · 검사창 숨김
pub(super) fn hide_console(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    command.creation_flags(0x08000000);
}
#[cfg(not(windows))]
// OS · 검사창 숨김
pub(super) fn hide_console(_: &mut Command) {}
