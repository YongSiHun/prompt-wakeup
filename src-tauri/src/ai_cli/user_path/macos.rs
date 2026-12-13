use super::super::login::shell_quote;
use crate::{
    security::require,
    storage::{err, Result},
};
use std::{
    env,
    fs::{self, OpenOptions},
    io::{Read, Write},
    os::unix::fs::OpenOptionsExt,
    path::{Path, PathBuf},
};

pub(super) fn register(executable: &Path) -> Result<()> {
    let home = dirs::home_dir().ok_or("사용자 홈 폴더를 찾을 수 없습니다.")?;
    let shell = env::var_os("SHELL").unwrap_or_else(|| "/bin/zsh".into());
    let shell = Path::new(&shell).file_name().and_then(|name| name.to_str());
    let directory = executable
        .parent()
        .and_then(Path::to_str)
        .ok_or("CLI 설치 폴더를 찾을 수 없습니다.")?;
    require(
        !directory.contains(':'),
        "콜론이 포함된 폴더를 PATH에 등록할 수 없습니다.",
    )?;

    let profile = shell_profile(&home, shell)?;
    if shell == Some("fish") {
        fs::create_dir_all(profile.parent().expect("fish profile has a parent")).map_err(err)?;
        return append_profile(&profile, &fish_entry(executable, directory));
    }
    append_profile(&profile, &posix_entry(executable, directory))
}

fn shell_profile(home: &Path, shell: Option<&str>) -> Result<PathBuf> {
    match shell {
        Some("zsh") => Ok(config_root("ZDOTDIR", home).join(".zshrc")),
        Some("bash") => Ok(bash_profile(home)),
        Some("sh" | "ksh") => Ok(home.join(".profile")),
        Some("fish") => {
            Ok(config_root("XDG_CONFIG_HOME", &home.join(".config")).join("fish/config.fish"))
        }
        _ => Err("로그인 셸의 사용자 설정 파일을 찾을 수 없습니다.".into()),
    }
}

fn config_root(variable: &str, fallback: &Path) -> PathBuf {
    env::var_os(variable)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
        .unwrap_or_else(|| fallback.to_path_buf())
}

fn bash_profile(home: &Path) -> PathBuf {
    [".bash_profile", ".bash_login", ".profile"]
        .map(|name| home.join(name))
        .into_iter()
        .find(|path| path.exists())
        .unwrap_or_else(|| home.join(".bash_profile"))
}

fn posix_entry(executable: &Path, directory: &str) -> String {
    let executable = shell_quote(&executable.to_string_lossy());
    let directory = shell_quote(directory);
    format!(
        "if [ -x {executable} ]; then case \":${{PATH-}}:\" in *:{directory}:*) ;; *) export PATH=\"${{PATH:+$PATH:}}\"{directory} ;; esac; fi # PromptWakeup"
    )
}

fn fish_entry(executable: &Path, directory: &str) -> String {
    let executable = fish_quote(&executable.to_string_lossy());
    let directory = fish_quote(directory);
    format!(
        "if test -x {executable}; and not contains -- {directory} $PATH; set -gx PATH $PATH {directory}; end # PromptWakeup"
    )
}

fn fish_quote(value: &str) -> String {
    format!("'{}'", value.replace('\\', "\\\\").replace('\'', "\\'"))
}

fn append_profile(profile: &Path, line: &str) -> Result<()> {
    let mut file = OpenOptions::new()
        .create(true)
        .read(true)
        .append(true)
        .mode(0o600)
        .custom_flags(libc::O_NONBLOCK)
        .open(profile)
        .map_err(err)?;
    require(
        file.metadata().map_err(err)?.is_file(),
        "셸 설정이 일반 파일이어야 합니다.",
    )?;
    let mut existing = Vec::new();
    file.read_to_end(&mut existing).map_err(err)?;
    if !existing
        .split(|&byte| byte == b'\n')
        .any(|entry| entry.strip_suffix(b"\r").unwrap_or(entry) == line.as_bytes())
    {
        file.write_all(format!("\n{line}\n").as_bytes())
            .map_err(err)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{os::unix::fs::PermissionsExt, process::Command};

    #[test]
    fn profile_appends_once_and_skips_uninstalled_agent() {
        let home = tempfile::tempdir().unwrap();
        let profile = home.path().join(".zshrc");
        let bin = home.path().join("Test user's bin");
        let agent = bin.join("codex");
        fs::create_dir(&bin).unwrap();
        fs::write(&agent, "#!/bin/sh\n").unwrap();
        fs::set_permissions(&agent, fs::Permissions::from_mode(0o700)).unwrap();
        fs::write(&profile, b"export PATH=/usr/bin:/bin").unwrap();

        let entry = posix_entry(&agent, bin.to_str().unwrap());
        append_profile(&profile, &entry).unwrap();
        append_profile(&profile, &entry).unwrap();
        assert_eq!(
            fs::read_to_string(&profile).unwrap(),
            format!("export PATH=/usr/bin:/bin\n{entry}\n")
        );
        assert_eq!(
            read_profile_path(&profile),
            format!("/usr/bin:/bin:{}", bin.display())
        );

        fs::remove_file(&agent).unwrap();
        assert_eq!(read_profile_path(&profile), "/usr/bin:/bin");
    }

    fn read_profile_path(profile: &Path) -> String {
        let output = Command::new("/bin/sh")
            .args(["-c", ". \"$1\"; . \"$1\"; printf '%s' \"$PATH\"", "sh"])
            .arg(profile)
            .output()
            .unwrap();
        assert!(output.status.success(), "{output:?}");
        String::from_utf8(output.stdout).unwrap()
    }
}
