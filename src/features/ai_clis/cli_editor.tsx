import { useId, useState, type FormEvent } from "react";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliInfo, type CliKind } from "../../types";
import { cliLabels } from "./cli_service";

// UI · CLI 실행 파일 연결 폼
export function CliEditor({
  kind: initialKind,
  path: initialPath = "",
  onClose,
  onSaved,
}: {
  kind?: CliKind;
  path?: string;
  onClose: () => void;
  onSaved?: (cli: CliInfo) => void;
}) {
  const pathId = useId();
  const [kind, setKind] = useState<CliKind | "">(initialKind ?? "");
  const [path, setPath] = useState(initialPath);
  const save = useOperation();
  const browse = useOperation();
  const busy = save.busy || browse.busy;
  const error = save.error ?? browse.error;
  const title = initialKind
    ? cliLabels[initialKind] + " 실행 파일"
    : "AI CLI 연결";

  // OS · 실행 파일 선택 결과 반영
  function chooseFile() {
    save.clearError();
    return browse.run(async () => {
      const selected = await tasks.chooseExecutable("CLI 실행 파일 선택");
      if (typeof selected === "string") setPath(selected);
    });
  }

  // CLI · 경로 검증과 연결 저장
  function submit(event: FormEvent) {
    event.preventDefault();
    browse.clearError();
    void save.run(async () => {
      if (!kind) throw new Error("연결할 AI CLI를 선택하세요.");
      if (!path.trim()) throw new Error("실행 파일 경로를 입력하세요.");
      const cli = await useAppStore.getState().registerCli(kind, path);
      onSaved?.(cli);
      onClose();
    });
  }

  return (
    <Modal
      title={title}
      confirmDismiss={kind !== (initialKind ?? "") || path !== initialPath}
      dismissDisabled={busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          {!initialKind && (
            <label>
              AI CLI
              <select
                required
                value={kind}
                data-autofocus
                onChange={(event) =>
                  setKind(event.target.value as CliKind | "")
                }
              >
                <option value="">AI CLI 선택</option>
                {cliKinds.map((name) => (
                  <option key={name} value={name}>
                    {cliLabels[name]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="path-field">
            <label htmlFor={pathId}>실행 파일 경로</label>
            <div className="field-row">
              <input
                required
                id={pathId}
                value={path}
                title={path}
                data-autofocus={initialKind ? true : undefined}
                spellCheck={false}
                onChange={(event) => {
                  save.clearError();
                  browse.clearError();
                  setPath(event.target.value);
                }}
                placeholder="설치된 CLI의 절대 경로"
              />
              <button type="button" onClick={() => void chooseFile()}>
                파일 선택
              </button>
            </div>
          </div>
          <p className="hint">
            실행 파일의 버전을 확인한 뒤 경로를 저장합니다.
          </p>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className="modal-actions">
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <button type="submit" className="primary" disabled={busy}>
            {save.busy ? "확인 중…" : "경로 저장"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
