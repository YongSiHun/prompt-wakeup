import { useCallback, useEffect, useState } from "react";
import { GuidedButton } from "../../components/guided_button";
import { useOperation } from "../../hooks/use_operation";
import { useResource } from "../../hooks/use_resource";
import { tasks } from "../../services/tasks";
import type { CliKind, CliPreflight } from "../../types";

const authMessages: Record<CliPreflight["auth"], string> = {
  signed_in: "CLI에 저장된 인증을 확인했습니다.",
  login_required: "CLI 로그인이 필요합니다.",
  login_expiring: "Claude 로그인 만료가 가까워요. 예약 전에 다시 로그인하세요.",
  credentials_configured:
    "인증 환경 변수를 찾았습니다. 첫 실행에서 유효성을 확인할 수 있습니다.",
  unverified: "CLI에서 인증 상태를 확인하지 못했습니다.",
};

export function CliReadiness({
  kind,
  path,
  directory,
}: {
  kind: CliKind;
  path: string;
  directory?: string;
}) {
  const settledDirectory = useSettledDirectory(directory);
  const load = useCallback(
    () => tasks.checkCliSetup(kind, path, settledDirectory),
    [kind, path, settledDirectory],
  );
  const { resource, retry } = useResource(load);

  return (
    <div className="readiness-check">
      <CliCheckResult resource={resource} kind={kind} path={path} />
      <GuidedButton
        disabled={resource.status === "loading"}
        onClick={retry}
        help="로그인이나 작업 폴더를 바꾼 뒤, 예약에 필요한 조건을 다시 확인합니다."
      >
        준비 다시 확인
      </GuidedButton>
    </div>
  );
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
  path,
}: {
  resource: ReturnType<typeof useResource<CliPreflight>>["resource"];
  kind: CliKind;
  path: string;
}) {
  if (resource.status === "loading")
    return <p role="status">CLI 준비 상태 확인 중…</p>;
  if (resource.status === "error")
    return (
      <p className="notice warning" role="status">
        {resource.message}
      </p>
    );
  const { auth, directory_issue } = resource.value;
  return (
    <div className="readiness-details" role="status">
      <p>{authMessages[auth]}</p>
      {(auth === "login_required" ||
        auth === "login_expiring" ||
        auth === "unverified") && <LoginInstructions kind={kind} path={path} />}
      {directory_issue && <p className="notice warning">{directory_issue}</p>}
    </div>
  );
}

function LoginInstructions({ kind, path }: { kind: CliKind; path: string }) {
  const { run, busy, error } = useOperation();
  const isGemini = kind === "gemini";
  return (
    <>
      <p className="hint">
        {isGemini
          ? "Gemini API 키 또는 Vertex AI 인증을 설정하세요. 개인 Google 계정만으로는 Gemini CLI에 연결할 수 없습니다."
          : "터미널에서 아래 명령을 실행한 뒤 브라우저에서 계정 로그인을 마치고 다시 확인하세요."}
      </p>
      {isGemini ? (
        <GuidedButton
          disabled={busy}
          onClick={() => void run(() => tasks.openSetupPage("gemini_auth"))}
          help="브라우저에서 Gemini API 키와 Vertex AI 설정 방법을 확인합니다."
        >
          Gemini 인증 안내
        </GuidedButton>
      ) : (
        <code className="login-command">{loginCommand(kind, path)}</code>
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function loginCommand(kind: Exclude<CliKind, "gemini">, path: string) {
  const command = /Win/i.test(navigator.userAgent)
    ? "& '" + path.replaceAll("'", "''") + "'"
    : "'" + path.replaceAll("'", "'\\''") + "'";
  return command + (kind === "codex" ? " login" : " auth login");
}
