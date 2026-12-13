use crate::{
    models::ScheduleTarget,
    storage::{err, Result, StorageRepository},
};

// 실행 · 작업 프로세스 시작
pub fn launch(
    repository: &StorageRepository,
    id: &str,
    target: &ScheduleTarget,
    manual: bool,
) -> Result<()> {
    uuid::Uuid::parse_str(id).map_err(|_| "실행 ID 오류")?;
    #[cfg(windows)]
    if let (true, ScheduleTarget::Desktop { desktop }) = (manual, target) {
        // Activate from the same process that received the user's click.
        crate::desktop_app::activate_for_manual_run(&repository.root, &desktop.app)?;
    }
    #[cfg(not(windows))]
    let _ = (repository, target, manual);

    let runner = std::env::current_exe().map_err(err)?;
    let mut command = std::process::Command::new(runner);
    command
        .args(["--run-job", id])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut child = command.spawn().map_err(err)?;
    #[cfg(windows)]
    if matches!(target, ScheduleTarget::Desktop { .. }) {
        unsafe {
            windows_sys::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow(child.id());
        }
    }
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}
