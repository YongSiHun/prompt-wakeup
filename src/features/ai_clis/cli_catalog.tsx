import { GuidedButton } from "../../components/guided_button";
import { useState } from "react";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliInfo, type CliKind } from "../../types";
import { CliEditor } from "./cli_editor";
import { cliLabels } from "./cli_service";
import { CliReadiness } from "./cli_readiness";

// UI · 설치된 CLI 검색과 경로 관리
export function CliCatalog() {
  const clis = useAppStore((state) => state.clis);
  const detecting = useAppStore((state) => state.detecting);
  const detectionError = useAppStore((state) => state.detectionError);
  const detect = useAppStore((state) => state.detect);
  const [editing, setEditing] = useState<CliKind | null>(null);
  return (
    <section className="panel" aria-labelledby="cli-heading">
      <header className="panel-heading">
        <h2 id="cli-heading">CLI 에이전트</h2>
        <GuidedButton
          help="이 기기에 설치된 Codex, Claude, Gemini CLI를 다시 찾습니다."
          helpLabel="설치된 CLI 에이전트 찾기"
          type="button"
          disabled={detecting}
          onClick={() => void detect()}
        >
          {detecting ? "CLI 에이전트 찾는 중…" : "설치된 CLI 에이전트 찾기"}
        </GuidedButton>
      </header>
      {detectionError && (
        <p role="alert" className="notice error cli-scan-error">
          {detectionError}
        </p>
      )}
      <div className="cli-list" aria-busy={detecting}>
        {cliKinds.map((kind) => (
          <CliRow
            key={kind}
            kind={kind}
            cli={clis.find((cli) => cli.kind === kind)}
            onEdit={setEditing}
          />
        ))}
      </div>
      {editing && (
        <CliEditor
          kind={editing}
          path={clis.find((cli) => cli.kind === editing)?.executable_path}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

// UI · CLI 연결 상태와 경로 표시
function CliRow({
  kind,
  cli,
  onEdit,
}: {
  kind: CliKind;
  cli?: CliInfo;
  onEdit: (kind: CliKind) => void;
}) {
  const path = cli?.executable_path;
  const connection = cli?.available ? "사용 가능" : "연결 안 됨";
  const label = path ? "연결 변경" : "설치·연결";
  const detail = cli?.available ? cli.version : cli?.validation_error;

  return (
    <article className="cli-row">
      <div className="cli-info">
        <div className="item-title">
          <h3>{cliLabels[kind]}</h3>
          <span
            className={
              "badge " + (cli?.available ? "completed" : "disconnected")
            }
          >
            {connection}
          </span>
        </div>
        {path && <code title={path}>{path}</code>}
        {detail && <p className="hint cli-version">{detail}</p>}
        {cli?.available && (
          <CliReadiness
            key={cli.executable_path}
            kind={kind}
            path={cli.executable_path}
          />
        )}
      </div>
      <GuidedButton
        help="공식 CLI를 설치하거나 실행 파일 경로를 직접 연결합니다."
        type="button"
        aria-label={cliLabels[kind] + " " + label}
        onClick={() => onEdit(kind)}
      >
        {label}
      </GuidedButton>
    </article>
  );
}
