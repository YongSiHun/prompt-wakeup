import { useCallback, useEffect, useRef, useState } from "react";
import { AgentReadiness } from "../../components/agent_readiness";
import { SetupProgress } from "../../components/setup_progress";
import { useOperation } from "../../hooks/use_operation";
import { useResource } from "../../hooks/use_resource";
import { tasks } from "../../services/tasks";
import type { CliKind, CliPreflight } from "../../types";

type Auth = CliPreflight["auth"];
type Check = ReturnType<typeof useResource<CliPreflight>>["resource"];

const authMessages: Record<Auth, string> = {
  signed_in: "로그인을 확인했습니다.",
  login_required: "로그인이 필요합니다.",
  login_expiring: "Claude 로그인 만료가 가까워요.",
  credentials_configured: "저장된 인증 정보가 있습니다.",
  gemini_api_key_selected: "Gemini CLI에 API 키 인증이 설정되어 있습니다.",
  unverified: "로그인 상태를 확인할 수 없습니다.",
};

function needsLogin(auth: Auth | undefined) {
  return auth === "login_required" || auth === "login_expiring";
}

export function CliReadiness({
  kind,
  path,
  directory,
  setup = false,
}: {
  kind: CliKind;
  path: string;
  directory?: string;
  setup?: boolean;
}) {
  const settledDirectory = useSettledDirectory(directory);
  const load = useCallback(
    () => tasks.checkCliSetup(kind, path, settledDirectory),
    [kind, path, settledDirectory],
  );
  const { resource, retry } = useResource(load);
  const auth = resource.status === "ready" ? resource.value.auth : undefined;
  const login = useCliLogin(kind, path, setup && needsLogin(auth));
  const checking = resource.status === "loading";
  const showLogin = needsLogin(auth) || auth === "unverified";

  useEffect(() => {
    if (!login.opened || !showLogin) return;
    const timer = window.setTimeout(retry, 4000);
    window.addEventListener("focus", retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", retry);
    };
  }, [login.opened, showLogin, retry]);

  return (
    <div className="setup-options">
      {setup && (
        <SetupProgress
          step={progressStep(resource, login.opened, showLogin)}
          busy={checking || login.busy}
        />
      )}
      <AgentReadiness
        error={login.error}
        actions={
          <>
            {showLogin && (
              <button
                type="button"
                disabled={login.busy}
                title="에이전트의 로그인 창을 엽니다."
                onClick={login.open}
              >
                {login.busy ? "여는 중…" : "로그인 창 열기"}
              </button>
            )}
            <button
              type="button"
              disabled={checking}
              title="로그인 상태와 작업 폴더를 다시 확인합니다."
              onClick={retry}
            >
              준비 다시 확인
            </button>
          </>
        }
      >
        <CliCheckResult
          resource={resource}
          kind={kind}
          loginOpened={login.opened}
        />
      </AgentReadiness>
    </div>
  );
}

function progressStep(
  resource: Check,
  loginOpened: boolean,
  showLogin: boolean,
) {
  if (resource.status === "loading") return loginOpened ? 2 : 1;
  return showLogin ? 1 : 2;
}

function useCliLogin(kind: CliKind, path: string, autoOpen: boolean) {
  const attempted = useRef(false);
  const [opened, setOpened] = useState(false);
  const { run, busy, error } = useOperation();
  const open = useCallback(
    () =>
      void run(async () => {
        await tasks.openCliLogin(kind, path);
        setOpened(true);
      }),
    [kind, path, run],
  );
  useEffect(() => {
    if (!autoOpen || attempted.current) return;
    attempted.current = true;
    open();
  }, [autoOpen, open]);
  return { open, opened, busy, error };
}

function useSettledDirectory(directory?: string) {
  const [settled, setSettled] = useState(directory);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(directory), 300);
    return () => window.clearTimeout(timer);
  }, [directory]);
  return settled;
}

function CliCheckResult({
  resource,
  kind,
  loginOpened,
}: {
  resource: Check;
  kind: CliKind;
  loginOpened: boolean;
}) {
  if (resource.status === "loading") return <p role="status">준비 확인 중…</p>;
  if (resource.status === "error")
    return (
      <p className="notice warning" role="status">
        {resource.message}
      </p>
    );
  const { auth, directory_issue } = resource.value;
  return (
    <div className="readiness-details" role="status">
      <AuthNotice auth={auth} kind={kind} loginOpened={loginOpened} />
      {directory_issue && <p className="notice warning">{directory_issue}</p>}
    </div>
  );
}

function AuthNotice({
  auth,
  kind,
  loginOpened,
}: {
  auth: Auth;
  kind: CliKind;
  loginOpened: boolean;
}) {
  if (!needsLogin(auth)) return <p>{authMessages[auth]}</p>;
  return (
    <p className="notice warning setup-warning">
      <strong>{authMessages[auth]}</strong>{" "}
      {loginOpened && loginInstructions(kind)}
    </p>
  );
}

function loginInstructions(kind: CliKind) {
  return kind === "gemini"
    ? "열린 창에서 Gemini API 키 또는 조직 계정으로 인증하세요."
    : "열린 창에서 계정에 로그인하세요.";
}
