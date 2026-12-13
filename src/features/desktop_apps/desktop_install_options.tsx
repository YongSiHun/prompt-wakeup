import { useEffect, useState } from "react";
import { GuidedButton } from "../../components/guided_button";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliKind } from "../../types";

const labels: Record<CliKind, string> = {
  codex: "ChatGPT (Codex)",
  claude: "Claude Desktop",
  gemini: "Gemini 데스크톱",
};

export function DesktopInstallOptions() {
  const scan = useAppStore((state) => state.scanApps);
  const [opened, setOpened] = useState(false);
  const { busy, error, run } = useOperation();

  useEffect(() => {
    if (!opened) return;
    const refresh = () => void scan();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [opened, scan]);

  function open(kind: CliKind) {
    void run(async () => {
      await tasks.openSetupPage(`${kind}_desktop`);
      setOpened(true);
    });
  }

  return (
    <details className="desktop-input-settings">
      <summary>데스크톱 앱 설치</summary>
      <div className="setup-options">
        <p className="hint">
          공식 페이지에서 설치를 마치고 돌아온 뒤 설치된 앱을 선택하고
          저장하세요.
        </p>
        <div className="actions">
          {cliKinds.map((kind) => (
            <GuidedButton
              key={kind}
              disabled={busy}
              onClick={() => open(kind)}
              help={
                labels[kind] + "의 공식 다운로드 페이지를 브라우저에서 엽니다."
              }
            >
              {labels[kind]}
            </GuidedButton>
          ))}
        </div>
        {opened && (
          <p className="hint" role="status">
            돌아오면 설치된 앱 목록을 갱신합니다. 앱이 보이지 않으면 목록
            새로고침을 누르세요.
          </p>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
