import { useCallback } from "react";
import { AgentReadiness } from "../../components/agent_readiness";
import { useOperation } from "../../hooks/use_operation";
import { useResource } from "../../hooks/use_resource";
import { tasks } from "../../services/tasks";
import type { DesktopApp } from "../../types";
import { isMac } from "./desktop_agents";

export function DesktopReadiness({
  app,
  compact = false,
}: {
  app: DesktopApp;
  compact?: boolean;
}) {
  const { busy, error, run } = useOperation();
  const { path, window_title: title } = app;
  const check = useCallback(
    () => tasks.checkDesktopSetup(path, title),
    [path, title],
  );
  const { resource, retry } = useResource(check);
  return (
    <AgentReadiness
      error={error}
      actions={
        <>
          <button
            title="대상 앱을 열어 로그인 상태와 입력란을 확인합니다."
            type="button"
            disabled={busy}
            onClick={() => void run(() => tasks.openDesktopApp(path))}
          >
            {busy ? "여는 중…" : "앱 열기"}
          </button>
          <button
            title="데스크톱 앱의 실행 조건을 다시 확인합니다."
            type="button"
            disabled={resource.status === "loading"}
            onClick={retry}
          >
            준비 다시 확인
          </button>
        </>
      }
    >
      <DesktopCheckResult resource={resource} />
      {!compact && <DesktopInstructions />}
    </AgentReadiness>
  );
}

function DesktopCheckResult({
  resource,
}: {
  resource: ReturnType<typeof useResource<void>>["resource"];
}) {
  if (resource.status === "error") {
    return (
      <p className="notice warning" role="status">
        {resource.message}
      </p>
    );
  }
  return (
    <p role="status">
      {resource.status === "loading"
        ? "준비 확인 중…"
        : "실행 조건을 확인했습니다."}
    </p>
  );
}

function DesktopInstructions() {
  return (
    <>
      <p className="notice warning setup-warning">
        <strong>로그인</strong>하고 대화 입력란을 열어 두세요. 예약 시간에는{" "}
        <strong>화면 잠금을 풀어야 합니다.</strong>
      </p>
      {isMac && (
        <p className="hint">
          macOS의 <strong>손쉬운 사용</strong>에서 PromptWakeup을 허용하세요.
        </p>
      )}
    </>
  );
}
