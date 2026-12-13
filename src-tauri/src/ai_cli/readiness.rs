use super::{validate_identity, version::probe};
use crate::{models::CliKind, security::validate_directory, storage::Result};
use serde::{Deserialize, Serialize};
use std::{fs::File, io::Read, path::Path};

#[derive(Serialize)]
pub struct CliReadiness {
    auth: AuthStatus,
    directory_issue: Option<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum AuthStatus {
    SignedIn,
    LoginRequired,
    LoginExpiring,
    CredentialsConfigured,
    GeminiApiKeySelected,
    Unverified,
}

pub(super) fn check(kind: CliKind, path: &str, directory: Option<&str>) -> Result<CliReadiness> {
    validate_identity(kind, path)?;
    Ok(CliReadiness {
        auth: authentication(kind, path),
        directory_issue: directory.and_then(|dir| workspace(kind, path, dir).err()),
    })
}

fn authentication(kind: CliKind, path: &str) -> AuthStatus {
    match kind {
        CliKind::Codex if has_env("CODEX_API_KEY") => AuthStatus::CredentialsConfigured,
        CliKind::Codex => codex_status(path),
        CliKind::Claude => claude_status(path),
        CliKind::Gemini => gemini_status(),
    }
}

fn codex_status(path: &str) -> AuthStatus {
    match probe(path, &["login", "status"], true) {
        Ok((status, _)) if status.success() => AuthStatus::SignedIn,
        Ok((_, output)) if output.lines().any(|line| line.trim() == "Not logged in") => {
            AuthStatus::LoginRequired
        }
        _ => AuthStatus::Unverified,
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClaudeAuth {
    logged_in: bool,
    auth_method: Option<String>,
    login_expires_at: Option<String>,
}

fn claude_status(path: &str) -> AuthStatus {
    let Ok((exit, output)) = probe(path, &["auth", "status"], false) else {
        return AuthStatus::Unverified;
    };
    match (exit.code(), serde_json::from_str::<ClaudeAuth>(&output)) {
        (Some(0), Ok(auth)) if auth.logged_in => active_claude_auth(&auth),
        (Some(1), Ok(auth)) if !auth.logged_in => AuthStatus::LoginRequired,
        _ => AuthStatus::Unverified,
    }
}

fn active_claude_auth(auth: &ClaudeAuth) -> AuthStatus {
    if matches!(
        auth.auth_method.as_deref(),
        Some("api_key" | "api_key_helper" | "third_party")
    ) {
        return AuthStatus::CredentialsConfigured;
    }
    let expires = auth
        .login_expires_at
        .as_deref()
        .and_then(|date| chrono::DateTime::parse_from_rfc3339(date).ok());
    if expires.is_some_and(|date| date <= chrono::Utc::now() + chrono::Duration::days(10)) {
        AuthStatus::LoginExpiring
    } else {
        AuthStatus::SignedIn
    }
}

fn gemini_status() -> AuthStatus {
    if [
        "GEMINI_API_KEY",
        "GOOGLE_API_KEY",
        "GOOGLE_APPLICATION_CREDENTIALS",
    ]
    .into_iter()
    .any(has_env)
    {
        AuthStatus::CredentialsConfigured
    } else {
        gemini_cached_auth(dirs::home_dir().as_deref())
    }
}

fn gemini_cached_auth(home: Option<&Path>) -> AuthStatus {
    let Some(home) = home else {
        return AuthStatus::Unverified;
    };
    let directory = home.join(".gemini");
    if gemini_api_key_selected(&directory.join("settings.json")) {
        return AuthStatus::GeminiApiKeySelected;
    }
    // Gemini validates OAuth credentials when a job runs.
    match directory.join("oauth_creds.json").metadata() {
        Ok(cache) if cache.is_file() && cache.len() > 2 => AuthStatus::CredentialsConfigured,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => AuthStatus::LoginRequired,
        _ => AuthStatus::Unverified,
    }
}

fn gemini_api_key_selected(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let Ok(file) = File::open(path) else {
        return false;
    };
    let Ok(settings) = serde_json::from_reader::<_, serde_json::Value>(file.take(1024 * 1024))
    else {
        return false;
    };
    settings
        .pointer("/security/auth/selectedType")
        .and_then(|value| value.as_str())
        == Some("gemini-api-key")
}

fn has_env(name: &str) -> bool {
    std::env::var_os(name).is_some_and(|value| !value.is_empty())
}

fn workspace(kind: CliKind, cli_path: &str, directory: &str) -> Result<()> {
    if directory.is_empty() {
        return Err("프롬프트로 수정하거나 실행할 파일이 있는 폴더를 선택해 주세요.".into());
    }
    validate_directory(directory, cli_path)?;
    if kind == CliKind::Codex && !inside_git_worktree(Path::new(directory)) {
        return Err(
            "프롬프트로 수정하거나 실행할 파일이 있는 프로젝트 폴더를 선택해 주세요.".into(),
        );
    }
    Ok(())
}

fn inside_git_worktree(path: &Path) -> bool {
    path.canonicalize()
        .unwrap_or_else(|_| path.to_path_buf())
        .ancestors()
        .any(|parent| parent.join(".git").exists())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_login_near_expiry_is_flagged_before_running_a_job() {
        let auth = ClaudeAuth {
            logged_in: true,
            auth_method: Some("claude.ai".into()),
            login_expires_at: Some((chrono::Utc::now() + chrono::Duration::days(2)).to_rfc3339()),
        };
        assert_eq!(active_claude_auth(&auth), AuthStatus::LoginExpiring);
    }

    #[test]
    fn gemini_api_key_selection_does_not_require_a_google_login_cache() {
        let home = tempfile::tempdir().unwrap();
        let directory = home.path().join(".gemini");
        std::fs::create_dir(&directory).unwrap();
        assert_eq!(
            gemini_cached_auth(Some(home.path())),
            AuthStatus::LoginRequired
        );

        std::fs::write(
            directory.join("settings.json"),
            r#"{"security":{"auth":{"selectedType":"gemini-api-key"}}}"#,
        )
        .unwrap();
        assert_eq!(
            gemini_cached_auth(Some(home.path())),
            AuthStatus::GeminiApiKeySelected
        );
    }

    #[test]
    fn git_workspace_check_accepts_a_worktree_subdirectory() {
        let directory = tempfile::tempdir().unwrap();
        let subdirectory = directory.path().join("project").join("src");
        std::fs::create_dir_all(&subdirectory).unwrap();
        assert!(!inside_git_worktree(&subdirectory));
        std::fs::write(
            subdirectory.parent().unwrap().join(".git"),
            "gitdir: another-directory",
        )
        .unwrap();
        assert!(inside_git_worktree(&subdirectory));
    }
}
