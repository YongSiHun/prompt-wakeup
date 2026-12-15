import { useCallback, useState, type FormEvent } from "react";
import { shallow } from "zustand/shallow";
import { Modal, ModalCancelButton } from "../../components/modal";
import { PathList } from "../../components/path_list";
import { useOperation } from "../../hooks/use_operation";
import { useResource } from "../../hooks/use_resource";
import { tasks } from "../../services/tasks";
import { isCliKind, type AgentId, type AgentIntegrations } from "../../types";

type EditorProps = { kind: AgentId; onClose: () => void; title: string };
type FileKind = keyof AgentIntegrations;

export function AgentIntegrationsEditor({
  kind,
  name,
  onClose,
}: Omit<EditorProps, "title"> & { name: string }) {
  const load = useCallback(() => tasks.agentIntegrations(kind), [kind]);
  const { resource, retry } = useResource(load);
  const title = name + " 스킬·MCP";
  if (resource.status === "ready") {
    return (
      <IntegrationForm
        kind={kind}
        title={title}
        initial={resource.value}
        onClose={onClose}
      />
    );
  }
  return (
    <Modal title={title} onClose={onClose}>
      {resource.status === "error" ? (
        <div className="modal-message">
          <p className="notice error" role="alert">
            {resource.message}
          </p>
          <button type="button" onClick={retry}>
            다시 불러오기
          </button>
        </div>
      ) : (
        <p className="modal-message" role="status">
          등록한 파일을 불러오는 중…
        </p>
      )}
    </Modal>
  );
}

function IntegrationForm({
  kind,
  title,
  initial,
  onClose,
}: EditorProps & { initial: AgentIntegrations }) {
  const [draft, setDraft] = useState(initial);
  const save = useOperation();
  const browse = useOperation();
  const busy = save.busy || browse.busy;
  const dirty =
    !shallow(draft.skill_files, initial.skill_files) ||
    !shallow(draft.mcp_files, initial.mcp_files);
  const error = save.error ?? browse.error;

  function chooseFiles(field: FileKind, label: string, extensions: string[]) {
    save.clearError();
    void browse.run(async () => {
      const selected = await tasks.chooseIntegrationFiles(
        label + " 선택",
        extensions,
      );
      if (!selected?.length) return;
      setDraft((current) => ({
        ...current,
        [field]: [...new Set([...current[field], ...selected])],
      }));
    });
  }

  function removeFile(field: FileKind, path: string) {
    save.clearError();
    browse.clearError();
    setDraft((current) => ({
      ...current,
      [field]: current[field].filter((value) => value !== path),
    }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    browse.clearError();
    void save.run(async () => {
      await tasks.saveAgentIntegrations(kind, draft);
      onClose();
    });
  }

  const fields: { field: FileKind; label: string; extensions: string[] }[] = [
    {
      field: "skill_files",
      label: "스킬 파일",
      extensions: ["md", "markdown"],
    },
    {
      field: "mcp_files",
      label: "MCP 설정 파일",
      extensions: kind === "codex" ? ["toml", "json"] : ["json"],
    },
  ];

  return (
    <Modal
      title={title}
      onClose={onClose}
      confirmDismiss={dirty}
      dismissDisabled={busy}
      wide
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          <p className="hint">
            이 에이전트의 다음 실행부터 저장한 설정을 적용합니다.
          </p>
          {fields.map(({ field, label, extensions }, index) => (
            <div className="integration-files" key={field}>
              <div className="field-label-row integration-file-heading">
                <strong className="field-label">{label}</strong>
                <button
                  type="button"
                  aria-label={label + " 추가"}
                  data-autofocus={index === 0 || undefined}
                  onClick={() => chooseFiles(field, label, extensions)}
                >
                  파일 추가
                </button>
              </div>
              <PathList
                label={label}
                paths={draft[field]}
                onRemove={(path) => removeFile(field, path)}
              />
            </div>
          ))}
          <IntegrationHint kind={kind} />
          <p className="hint">
            스킬과 MCP 설정 파일은 UTF-8로 저장하세요. 스킬 파일과 MCP 설정
            파일은 에이전트당 각각 합계 1 MB까지 등록할 수 있으며, 두 목록의
            파일 경로 합계는 32 KiB까지 저장할 수 있습니다.
          </p>
          <p className="hint">
            여러 MCP 파일에 같은 서버 이름이 있으면 저장할 때 해당 이름과 파일을
            표시합니다. 파일을 수정하면 다음 실행에 반영됩니다. 직접 연결한
            CLI의 실행 인수를 변경한 경우 대기 중인 예약도 다시 저장해야 새
            인수가 적용됩니다.
          </p>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className="modal-actions">
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <button type="submit" className="primary" disabled={busy || !dirty}>
            {save.busy ? "저장 중…" : "저장"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function IntegrationHint({ kind }: { kind: AgentId }) {
  if (!isCliKind(kind)) {
    return (
      <p className="hint">
        CLI의 MCP 설정 파일 옵션 뒤에 <code>{"{mcp_config}"}</code>를 실행 인수
        한 줄로 추가하세요.
      </p>
    );
  }
  if (kind === "codex") {
    return (
      <p className="hint">
        Codex CLI 0.134.0 이상에서 TOML의 <code>[mcp_servers]</code> 또는 JSON의{" "}
        <code>mcpServers</code>를 사용할 수 있습니다.
      </p>
    );
  }
  return (
    <p className="hint">
      <code>mcpServers</code>가 포함된 JSON 파일을 선택하세요.
    </p>
  );
}
