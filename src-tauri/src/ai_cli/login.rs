use super::validate_identity;
use crate::{models::CliKind, storage::Result};

pub fn open_login(kind: CliKind, path: &str) -> Result<()> {
    validate_identity(kind, path)?;
    open_terminal(path, login_args(kind))
        .map_err(|error| format!("로그인 창을 열지 못했습니다. {error}"))
}

fn login_args(kind: CliKind) -> &'static [&'static str] {
    match kind {
        CliKind::Codex => &["login"],
        CliKind::Claude => &["auth", "login"],
        CliKind::Gemini => &[],
    }
}

#[cfg(windows)]
fn open_terminal(path: &str, args: &[&str]) -> Result<()> {
    use crate::storage::err;
    use std::os::windows::process::CommandExt;
    use windows_sys::Win32::System::Threading::CREATE_NEW_CONSOLE;

    let args: Vec<String> = args.iter().map(|arg| (*arg).into()).collect();
    let mut command = super::command(path, &args)?;
    if let Some(home) = dirs::home_dir() {
        command.current_dir(home);
    }
    let mut child = command
        .creation_flags(CREATE_NEW_CONSOLE)
        .spawn()
        .map_err(err)?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(target_os = "macos")]
fn open_terminal(path: &str, args: &[&str]) -> Result<()> {
    use crate::storage::err;
    use std::{fs, io::Write, os::unix::fs::PermissionsExt, process::Command};

    let search_path = super::environment::path();
    let search_path = search_path.to_string_lossy();
    let mut script = tempfile::Builder::new()
        .prefix("prompt-wakeup-login-")
        .suffix(".command")
        .tempfile()
        .map_err(err)?;
    write!(script, "{}", terminal_script(path, args, &search_path)).map_err(err)?;
    script
        .as_file()
        .set_permissions(fs::Permissions::from_mode(0o700))
        .map_err(err)?;
    let script_path = script.into_temp_path().keep().map_err(err)?;
    let status = Command::new("/usr/bin/open")
        .args(["-b", "com.apple.Terminal"])
        .arg(&script_path)
        .status();
    if status.is_ok_and(|status| status.success()) {
        return Ok(());
    }
    let _ = fs::remove_file(script_path);
    Err("macOS 터미널을 확인하세요.".into())
}

#[cfg(any(target_os = "macos", test))]
fn terminal_script(path: &str, args: &[&str], search_path: &str) -> String {
    let command = std::iter::once(path)
        .chain(args.iter().copied())
        .map(shell_quote)
        .collect::<Vec<_>>()
        .join(" ");
    format!(
        "#!/bin/sh\n/bin/rm -f \"$0\"\ncd \"$HOME\" || exit 1\nexport PATH={}\nexec {command}\n",
        shell_quote(search_path)
    )
}

#[cfg(any(target_os = "macos", test))]
pub(super) fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

#[cfg(not(any(windows, target_os = "macos")))]
fn open_terminal(_: &str, _: &[&str]) -> Result<()> {
    Err("이 시스템에서는 로그인 창을 열 수 없습니다.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn official_login_arguments_are_specific_to_each_cli() {
        assert_eq!(login_args(CliKind::Codex), &["login"]);
        assert_eq!(login_args(CliKind::Claude), &["auth", "login"]);
        assert!(login_args(CliKind::Gemini).is_empty());
    }

    #[test]
    fn terminal_script_quotes_paths_and_passes_only_fixed_login_args() {
        let script = terminal_script(
            "/Applications/Lee's Tools/claude",
            &["auth", "login"],
            "/usr/bin",
        );
        assert!(script.contains("exec '/Applications/Lee'\\''s Tools/claude' 'auth' 'login'\n"));
    }
}
