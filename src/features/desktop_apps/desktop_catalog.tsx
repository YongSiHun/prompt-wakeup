import { GuidedButton } from "../../components/guided_button";
import { useState } from "react";
import { ConfirmButton } from "../../components/confirm_button";
import { useAppStore } from "../../stores/app_store";
import type { DesktopConnection } from "../../types";
import { installedPrefix, useDesktopAgents } from "./desktop_agents";
import { DesktopEditor } from "./desktop_editor";

export function DesktopCatalog() {
  const apps = useDesktopAgents();
  const scanning = useAppStore((state) => state.scanningApps);
  const error = useAppStore((state) => state.appScanError);
  const scan = useAppStore((state) => state.scanApps);
  const [editing, setEditing] = useState<DesktopConnection | "new" | null>(
    null,
  );

  return (
    <section className="panel" aria-labelledby="desktop-heading">
      <header className="panel-heading">
        <h2 id="desktop-heading">데스크톱 에이전트</h2>
        <div className="actions">
          <GuidedButton
            help="이 기기에 설치한 앱을 다시 찾아 목록을 갱신합니다."
            helpLabel="설치된 앱 다시 찾기"
            type="button"
            disabled={scanning}
            onClick={() => void scan()}
          >
            {scanning ? "찾는 중…" : "설치된 앱 다시 찾기"}
          </GuidedButton>
          <GuidedButton
            help="공식 설치 페이지를 열거나 이미 설치된 데스크톱 앱을 연결합니다."
            type="button"
            onClick={() => setEditing("new")}
          >
            데스크톱 앱 추가
          </GuidedButton>
        </div>
      </header>
      {error && (
        <p className="notice error cli-scan-error" role="alert">
          {error}
        </p>
      )}
      {apps.length === 0 && !scanning && !error && (
        <p className="hint">
          Codex, Claude, Gemini 같은 AI 앱이나 텍스트를 입력할 수 있는 다른 앱을
          추가하세요.
        </p>
      )}
      <div aria-busy={scanning}>
        {apps.map((app) => (
          <DesktopRow key={app.id} app={app} onEdit={() => setEditing(app)} />
        ))}
      </div>
      {editing && (
        <DesktopEditor
          app={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function DesktopRow({
  app,
  onEdit,
}: {
  app: DesktopConnection;
  onEdit: () => void;
}) {
  const saved = !app.id.startsWith(installedPrefix);
  return (
    <article className="cli-row">
      <h3>{app.name}</h3>
      <div className="actions">
        <GuidedButton
          help="연결한 앱의 경로, 창 제목과 입력 단축키를 확인하고 변경합니다."
          type="button"
          aria-label={app.name + " 설정"}
          onClick={onEdit}
        >
          설정
        </GuidedButton>
        {saved && (
          <ConfirmButton
            label="연결 해제"
            ariaLabel={app.name + " 연결 해제"}
            dialogTitle="앱 연결을 해제할까요?"
            name={app.name}
            description="기존 예약에는 저장 당시의 앱 설정이 적용됩니다."
            onConfirm={() => useAppStore.getState().removeDesktopApp(app.id)}
          />
        )}
      </div>
    </article>
  );
}
