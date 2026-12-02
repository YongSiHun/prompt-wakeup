import { availableClis } from "./cli_service";
import { CliEditor } from "./cli_editor";
import { useState } from "react";
import type { CliInfo } from "../../types";

// UI: CLI 목록.
export function CliCatalog({
  clis,
  busy,
  onDetect,
}: {
  clis: CliInfo[];
  busy: boolean;
  onDetect: () => void;
}) {
  const [editing, setEditing] = useState<CliInfo | "new" | null>(null);
  const detected = availableClis(clis);
  return (
    <section className="settings-section">
      <div className="section-heading">
        <h2>AI CLI 관리</h2>
        <div className="actions">
          <button disabled={busy} onClick={onDetect}>
            다시 찾기
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => setEditing("new")}
          >
            CLI 추가
          </button>
        </div>
      </div>
      {detected.length === 0 && (
        <p className="hint">
          사용 가능한 CLI가 없습니다. 설치한 CLI의 실행 파일을 선택해
          추가하세요.
        </p>
      )}
      {detected.map((cli) => (
        <CliRow key={cli.kind} cli={cli} busy={busy} onEdit={setEditing} />
      ))}
      {editing && (
        <CliEditor
          cli={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

// UI: CLI 항목.
function CliRow({
  cli,
  busy,
  onEdit,
}: {
  cli: CliInfo;
  busy: boolean;
  onEdit: (cli: CliInfo) => void;
}) {
  return (
    <article className="detect">
      <div className="card-title">
        <h3>{cli.kind}</h3>
      </div>
      {cli.version && <p className="hint">{cli.version}</p>}
      <code>{cli.executable_path}</code>
      <div className="actions">
        <button disabled={busy} onClick={() => onEdit(cli)}>
          수정
        </button>
      </div>
    </article>
  );
}
