import { useId, useState, type FormEvent } from "react";
import { desktop } from "../../data/desktop";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliInfo, type CliKind } from "../../types";
import { registerCli } from "./cli_service";

// UI: CLI 등록·수정.
export function CliEditor({
  cli,
  onClose,
  onSaved,
}: {
  cli?: CliInfo;
  onClose: () => void;
  onSaved?: (cli: CliInfo) => void;
}) {
  const pathId = useId();
  const [kind, setKind] = useState<CliKind | "">(cli?.kind ?? "");
  const [path, setPath] = useState(cli?.executable_path ?? "");
  const [busy, setBusy] = useState(false);
  const store = useAppStore.getState();
  // I/O: 실행 파일 선택.
  async function browse() {
    try {
      const selected = await desktop.chooseExecutable("CLI 실행 파일 선택");
      if (typeof selected === "string") setPath(selected);
    } catch (error) {
      store.setError(String(error));
    }
  }
  // IPC: 입력 검증·저장.
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    store.setError(null);
    try {
      if (!kind) throw new Error("CLI 이름을 선택하세요.");
      const saved = await registerCli(kind, path);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      store.setError(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={cli ? "CLI 수정" : "CLI 추가"}
      confirmDismiss={
        kind !== (cli?.kind ?? "") || path !== (cli?.executable_path ?? "")
      }
      dismissDisabled={busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <label>
          CLI 이름
          <select
            required
            value={kind}
            disabled={busy || !!cli}
            onChange={(event) => setKind(event.target.value as CliKind)}
          >
            <option value="">CLI를 선택하세요</option>
            {cliKinds.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <div className="path-field">
          <label htmlFor={pathId}>실행 파일 경로</label>
          <div className="row">
            <input
              required
              id={pathId}
              value={path}
              disabled={busy}
              onChange={(event) => setPath(event.target.value)}
              placeholder="CLI 실행 파일의 절대 경로"
            />
            <button type="button" disabled={busy} onClick={() => void browse()}>
              파일 선택
            </button>
          </div>
        </div>
        <p className="hint">
          선택한 CLI의 실행 파일과 버전을 확인한 후 저장합니다. 같은 이름이 이미
          있으면 경로를 갱신합니다.
        </p>
        <footer>
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <button className="primary" disabled={busy}>
            {busy ? "확인 중…" : "저장"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
