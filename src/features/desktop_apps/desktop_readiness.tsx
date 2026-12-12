import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import type { DesktopApp } from "../../types";
import { isMac } from "./desktop_agents";

export function DesktopReadiness({ app }: { app: DesktopApp }) {
  const { busy, error, run } = useOperation();
  return (
    <div className="desktop-readiness">
      <div>
        <p>로그인이 필요한 앱은 해당 앱에서 미리 로그인해 두세요.</p>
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
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(() => tasks.openDesktopApp(app.path))}
      >
        {busy ? "여는 중…" : "앱 열기"}
      </button>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
