use super::command;
use crate::{
    security::require,
    storage::{err, Result},
};
use std::{
    io::Read,
    process::{Child, Command, ExitStatus, Stdio},
    time::{Duration, Instant},
};

const VERSION_TIMEOUT: Duration = Duration::from_secs(5);

// CLI · 제한 시간 내 버전 조회
pub fn version(path: &str) -> Result<String> {
    let started = Instant::now();
    let mut command = command(path, &["--version".into()])?;
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    hide_probe(&mut command);
    let mut child = command.spawn().map_err(err)?;
    let stdout = child.stdout.take().ok_or("CLI 출력 채널이 없습니다.")?;
    // Drain stdout while waiting: a full pipe otherwise blocks the CLI from exiting.
    let (sender, output) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = sender.send(read_version_output(stdout));
    });
    let status = wait_for_version(&mut child)?;
    require(
        status.success(),
        "CLI 버전을 확인하지 못했습니다. 터미널에서 CLI가 실행되는지 확인하세요.",
    )?;
    output
        .recv_timeout(VERSION_TIMEOUT.saturating_sub(started.elapsed()))
        .map_err(|_| "제한 시간 안에 CLI 버전 출력을 읽을 수 없습니다.")?
}
// I/O · 버전 출력 제한·파이프 배출
fn read_version_output(mut stdout: impl Read) -> Result<String> {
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
    Err("CLI 버전 확인 시간이 초과됐습니다.".into())
}
#[cfg(windows)]
// OS · 검사창 숨김
fn hide_probe(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    command.creation_flags(0x08000000);
}
#[cfg(not(windows))]
// OS · 검사창 숨김
fn hide_probe(_: &mut Command) {}
