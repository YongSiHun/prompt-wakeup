use super::{command, find, inspect, version::hide_console};
use crate::{
    models::{CliInfo, CliKind},
    security::require,
    storage::{err, require_directory, Result},
};
use std::{
    fs::{self, File, OpenOptions},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

const NPM_REQUIRED: &str =
    "npm이 포함된 Node.js LTS를 설치한 뒤 이 화면에서 다시 시도하세요. 공식 CLI 설치 안내에서 다른 설치 방법도 확인할 수 있습니다.";

pub(super) fn install(root: &Path, kind: CliKind) -> Result<CliInfo> {
    let prefix = install_directory(root, kind)?;
    let path = installed_path(&prefix, kind);
    let existing = inspect(kind, path.clone());
    if existing.available {
        return Ok(existing);
    }

    let node = find("node").ok_or(NPM_REQUIRED)?;
    let npm = find("npm").ok_or(NPM_REQUIRED)?;
    let output = install_command(&node, &npm, &prefix, kind)?
        .output()
        .map_err(|error| format!("npm을 실행할 수 없습니다. {error}"))?;
    if !output.status.success() {
        return Err(install_error(&String::from_utf8_lossy(&output.stderr)).into());
    }

    let info = inspect(kind, path);
    require(
        info.available,
        "설치는 완료됐지만 CLI를 실행하지 못했습니다. Node.js 버전과 공식 설치 안내를 확인하세요.",
    )?;
    Ok(info)
}

pub(crate) fn prefix(root: &Path, kind: CliKind) -> PathBuf {
    root.join("clis").join(kind.name())
}

fn install_directory(root: &Path, kind: CliKind) -> Result<PathBuf> {
    let prefix = prefix(root, kind);
    fs::create_dir_all(&prefix).map_err(err)?;
    require_directory(&prefix)?;
    Ok(prefix)
}

pub(crate) fn lock(root: &Path, kind: CliKind) -> Result<File> {
    require_directory(root)?;
    let base = root.join("clis");
    fs::create_dir_all(&base).map_err(err)?;
    require_directory(&base)?;
    let lock = OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(base.join(format!("{}.lock", kind.name())))
        .map_err(err)?;
    lock.try_lock()
        .map_err(|_| "이 CLI의 설치 또는 제거가 진행 중입니다.")?;
    Ok(lock)
}

pub(crate) fn present(root: &Path, kind: CliKind) -> bool {
    let prefix = prefix(root, kind);
    if require_directory(root).is_err()
        || require_directory(&root.join("clis")).is_err()
        || require_directory(&prefix).is_err()
    {
        return false;
    }
    prefix.read_dir().is_ok_and(|mut entries| {
        entries.any(|entry| entry.is_ok_and(|file| file.file_name() != "install.lock"))
    })
}

// Move only the private installation aside before saving the new connection state.
pub(crate) fn uninstall(
    root: &Path,
    kind: CliKind,
    commit: impl FnOnce() -> Result<()>,
) -> Result<Option<tempfile::TempDir>> {
    let base = root.join("clis");
    require_directory(root)?;
    require_directory(&base)?;
    let prefix = prefix(root, kind);
    match fs::symlink_metadata(&prefix) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return commit().map(|()| None);
        }
        Err(error) => return Err(err(error)),
        Ok(_) => require_directory(&prefix)?,
    }
    let trash = tempfile::Builder::new()
        .prefix(".removed-cli-")
        .tempdir_in(&base)
        .map_err(err)?;
    let staged = trash.path().join(kind.name());
    fs::rename(&prefix, &staged)
        .map_err(|error| format!("CLI 설치 파일을 제거할 수 없습니다. {error}"))?;
    if let Err(error) = commit() {
        if let Err(restore_error) = fs::rename(&staged, &prefix) {
            let backup = trash.keep();
            return Err(format!(
                "{error} 설치 파일을 복구할 수 없습니다. {} ({restore_error})",
                backup.display()
            ));
        }
        return Err(error);
    }
    Ok(Some(trash))
}

pub(crate) fn installed_path(prefix: &Path, kind: CliKind) -> String {
    let path = if cfg!(windows) {
        prefix.join(format!("{}.cmd", kind.name()))
    } else {
        prefix.join("bin").join(kind.name())
    };
    path.to_string_lossy().into_owned()
}

fn package(kind: CliKind) -> &'static str {
    match kind {
        CliKind::Codex => "@openai/codex",
        CliKind::Claude => "@anthropic-ai/claude-code",
        CliKind::Gemini => "@google/gemini-cli",
    }
}

fn install_command(node: &str, npm: &str, prefix: &Path, kind: CliKind) -> Result<Command> {
    let args = [
        "install",
        "--global",
        "--no-audit",
        "--no-fund",
        package(kind),
    ];
    let mut command = command(npm, &args.map(str::to_owned))?;
    super::prepend_search_directory(&mut command, Path::new(node))?;
    command
        .current_dir(prefix)
        .env("npm_config_prefix", prefix)
        .env("npm_config_engine_strict", "true")
        .env("npm_config_fetch_timeout", "30000")
        .env("npm_config_fetch_retries", "1")
        .env("npm_config_loglevel", "error")
        .env("npm_config_progress", "false")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    hide_console(&mut command);
    Ok(command)
}

fn install_error(stderr: &str) -> &'static str {
    if stderr.contains("EBADENGINE") {
        return "이 CLI에는 더 새로운 Node.js가 필요합니다. Node.js LTS로 업데이트한 뒤 다시 시도하세요.";
    }
    if [
        "FetchError",
        "ENOTFOUND",
        "ETIMEDOUT",
        "ECONN",
        "EAI_AGAIN",
        "ENETUNREACH",
        "E401",
        "E403",
    ]
    .iter()
    .any(|code| stderr.contains(code))
    {
        return "CLI 패키지를 내려받지 못했습니다. 인터넷 연결이나 프록시, npm 레지스트리 접근 권한을 확인하세요.";
    }
    if ["EACCES", "EPERM"].iter().any(|code| stderr.contains(code)) {
        return "CLI 설치 폴더에 쓸 수 없습니다. 다른 설치가 진행 중인지 또는 폴더 권한을 확인하세요.";
    }
    "CLI 설치를 완료하지 못했습니다. npm 설정을 확인하거나 공식 설치 안내를 따라 설치하세요."
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn installer_uses_the_official_package_and_private_prefix() {
        let directory = tempfile::tempdir().unwrap();
        let npm = directory.path().join("npm.exe");
        fs::write(&npm, "").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&npm, fs::Permissions::from_mode(0o700)).unwrap();
        }
        let prefix = install_directory(directory.path(), CliKind::Codex).unwrap();
        let command = install_command(
            npm.to_str().unwrap(),
            npm.to_str().unwrap(),
            &prefix,
            CliKind::Codex,
        )
        .unwrap();
        assert_eq!(command.get_args().last().unwrap(), "@openai/codex");
        assert_eq!(
            command
                .get_envs()
                .find(|(name, _)| *name == "npm_config_prefix")
                .unwrap()
                .1,
            Some(prefix.as_os_str())
        );
    }

    #[test]
    fn uninstall_restores_the_private_install_if_settings_cannot_be_saved() {
        let root = tempfile::tempdir().unwrap();
        let prefix = install_directory(root.path(), CliKind::Codex).unwrap();
        let other = install_directory(root.path(), CliKind::Claude).unwrap();
        fs::write(prefix.join("package"), "test").unwrap();
        fs::write(other.join("package"), "other").unwrap();

        let result = uninstall(root.path(), CliKind::Codex, || Err("save failed".into()));
        assert_eq!(result.unwrap_err(), "save failed");
        assert!(prefix.join("package").is_file());
        assert!(other.join("package").is_file());
    }

    #[test]
    fn npm_fetch_permission_denial_suggests_checking_registry_access() {
        let message =
            install_error("npm error code EACCES\nFetchError: request to the registry failed");
        assert!(message.contains("npm 레지스트리"));
    }

    #[cfg(windows)]
    #[test]
    fn windows_npm_shim_installs_a_runnable_cli_in_a_path_with_spaces() {
        let directory = tempfile::Builder::new()
            .prefix("CLI installation ")
            .tempdir()
            .unwrap();
        let npm = directory.path().join("npm.cmd");
        fs::write(
            &npm,
            concat!(
                "@echo off\r\n",
                "if not \"%~5\"==\"@openai/codex\" exit /b 2\r\n",
                "echo @echo off> \"%npm_config_prefix%\\codex.cmd\"\r\n",
                "echo echo codex-test 1.0>> \"%npm_config_prefix%\\codex.cmd\"\r\n",
            ),
        )
        .unwrap();
        let prefix = install_directory(directory.path(), CliKind::Codex).unwrap();
        let output = install_command(
            npm.to_str().unwrap(),
            npm.to_str().unwrap(),
            &prefix,
            CliKind::Codex,
        )
        .unwrap()
        .output()
        .unwrap();
        assert!(output.status.success(), "{:?}", output);
        let app = inspect(CliKind::Codex, installed_path(&prefix, CliKind::Codex));
        assert_eq!(
            app.version.as_deref(),
            Some("codex-test 1.0"),
            "{:?}",
            app.validation_error
        );
    }
}
