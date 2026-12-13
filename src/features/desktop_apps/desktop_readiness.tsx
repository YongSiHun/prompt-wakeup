import { useCallback } from "react";
import { GuidedButton } from "../../components/guided_button";
import { useOperation } from "../../hooks/use_operation";
import { useResource } from "../../hooks/use_resource";
import { tasks } from "../../services/tasks";
import type { DesktopApp } from "../../types";
import { isMac } from "./desktop_agents";

export function DesktopReadiness({ app }: { app: DesktopApp }) {
  const { busy, error, run } = useOperation();
  const { path, window_title: title } = app;
  const check = useCallback(
    () => tasks.checkDesktopSetup(path, title),
    [path, title],
  );
  const { resource, retry } = useResource(check);
  return (
    <div className="desktop-readiness">
      <div>
        <p role="status">
          {resource.status === "loading" && "데스크톱 실행 조건 확인 중…"}
          {resource.status === "ready" &&
            "이 기기의 데스크톱 실행 조건을 확인했습니다."}
          {resource.status === "error" && resource.message}
        </p>
        <p className="hint">앱을 열고 직접 로그인 상태를 확인하세요.</p>
        <p className="hint">
          사용할 대화나 작업 화면을 열고, 빈 입력란을 선택해 두세요. 예약
          시간에는 화면 잠금이 풀려 있어야 합니다.
        </p>
        {isMac && (
          <p className="hint">
            macOS의 시스템 설정 → 개인정보 보호 및 보안 → 손쉬운 사용에서
            PromptWakeup을 허용하세요.
          </p>
        )}
      </div>
      <div className="actions desktop-readiness-actions">
        <GuidedButton
          disabled={busy}
          onClick={() => void run(() => tasks.openDesktopApp(path))}
          helpLabel="앱 열기"
          help="대상 앱을 열어 로그인 상태와 빈 입력란을 확인합니다."
        >
          {busy ? "여는 중…" : "앱 열기"}
        </GuidedButton>
        <GuidedButton
          disabled={resource.status === "loading"}
          onClick={retry}
          help="설치 경로와 현재 화면, 창 또는 손쉬운 사용 권한을 다시 확인합니다."
        >
          준비 다시 확인
        </GuidedButton>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
