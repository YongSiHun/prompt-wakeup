use crate::{
    ai_cli::{self, LaunchMode},
    models::CliTarget,
    storage::{err, Result},
};
use std::{
    fs,
    io::{self, Read, Write},
    path::Path,
    process::{Child, ExitStatus, Stdio},
};

// CLI · stdin 전달·출력 저장
pub(super) fn execute(
    target: &CliTarget,
    mode: LaunchMode,
    prompt: impl Read + Send,
    output: &fs::File,
    response: Option<&mut fs::File>,
    scratch: &Path,
) -> Result<Option<i32>> {
    let skills = ai_cli::skill_context(&target.agent.integrations.skill_files)?;
    let mut prompt = skills.as_bytes().chain(prompt);
    let (mut command, _mcp_config) = ai_cli::launch_command(target, mode, scratch)?;
    let stdout = if response.is_some() {
        Stdio::piped()
    } else {
        Stdio::from(output.try_clone().map_err(err)?)
    };
    command
        .stdin(Stdio::piped())
        .stdout(stdout)
        .stderr(Stdio::from(output.try_clone().map_err(err)?));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command
        .spawn()
        .map_err(|error| format!("AI 에이전트를 시작하지 못했습니다. {error}"))?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or("AI 에이전트에 요청 내용을 보내지 못했습니다.")?;
    std::thread::scope(|scope| {
        let writer = scope.spawn(move || io::copy(&mut prompt, &mut stdin));
        let captured = copy_response(&mut child, output, response);
        if captured.is_err() {
            let _ = child.kill();
        }
        let status = child.wait().map_err(err)?;
        captured?;
        let delivered = writer
            .join()
            .map_err(|_| "AI 에이전트에 요청 내용을 보내지 못했습니다.")?;
        validate_delivery(status, delivered)?;
        Ok(status.code())
    })
}

fn copy_response(
    child: &mut Child,
    mut output: &fs::File,
    response: Option<&mut fs::File>,
) -> Result<()> {
    let Some(response) = response else {
        return Ok(());
    };
    let mut stdout = child
        .stdout
        .take()
        .ok_or("에이전트의 출력을 읽을 수 없습니다.")?;
    let mut buffer = [0; 16 * 1024];
    loop {
        let size = stdout.read(&mut buffer).map_err(err)?;
        if size == 0 {
            return Ok(());
        }
        output.write_all(&buffer[..size]).map_err(err)?;
        response.write_all(&buffer[..size]).map_err(err)?;
    }
}

// 검증 · 정상 종료 시 입력 전달 확인
fn validate_delivery(status: ExitStatus, delivered: io::Result<u64>) -> Result<()> {
    if status.success() {
        delivered.map_err(err)?;
    }
    Ok(())
}
