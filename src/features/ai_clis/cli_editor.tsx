import { useId, useState, type FormEvent } from "react";
import { GuidedButton } from "../../components/guided_button";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliInfo, type CliKind } from "../../types";
import { cliLabels } from "./cli_service";
import { CliInstallLinks } from "./cli_install_links";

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
  const available = useAppStore((state) =>
    state.clis.some((cli) => cli.kind === kind && cli.available),
  );
  const save = useOperation();
  const browse = useOperation();
  const install = useOperation();
  const busy = save.busy || browse.busy || install.busy;
  const error = install.error ?? save.error ?? browse.error;
  const title = initialKind
    ? cliLabels[initialKind] + " 연결"
    : "CLI 에이전트 연결";

  // OS · 실행 파일 선택 결과 반영
  function chooseFile() {
    save.clearError();
    return browse.run(async () => {
      const selected = await tasks.chooseExecutable("CLI 실행 파일 선택");
      if (typeof selected === "string") setPath(selected);
    });
  }

  // CLI · 경로 검증과 연결 저장
  function installSelected() {
    if (!kind) return;
    save.clearError();
    browse.clearError();
    void install.run(async () => {
      const cli = await useAppStore.getState().installCli(kind);
      onSaved?.(cli);
      onClose();
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    browse.clearError();
    install.clearError();
    void save.run(async () => {
      if (!kind) throw new Error("연결할 CLI 에이전트를 선택하세요.");
      if (!path.trim()) throw new Error("연결할 파일을 선택하세요.");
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
              AI 에이전트
              <select
                required
                value={kind}
                data-autofocus
                onChange={(event) =>
                  setKind(event.target.value as CliKind | "")
                }
              >
                <option value="">CLI 에이전트 선택</option>
                {cliKinds.map((name) => (
                  <option key={name} value={name}>
                    {cliLabels[name]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind && !available && (
            <div className="setup-options">
              <GuidedButton
                className="primary"
                onClick={installSelected}
                help="이미 설치된 CLI를 먼저 찾습니다. 없으면 공식 패키지를 설치하고 이 앱에 연결합니다."
                helpLabel="설치하고 연결"
              >
                {install.busy ? "설치 중…" : "설치하고 연결"}
              </GuidedButton>
              <CliInstallLinks kind={kind} />
              <p className="hint">
                앱에서 새로 설치할 때는 Node.js LTS가 필요합니다.
              </p>
            </div>
          )}
          <div className="path-field">
            <label htmlFor={pathId}>파일 위치</label>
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
                placeholder="파일 위치 붙여넣기"
              />
              <GuidedButton
                help="설치한 CLI의 실행 파일을 파일 선택 창에서 고릅니다."
                type="button"
                onClick={() => void chooseFile()}
              >
                파일 선택
              </GuidedButton>
            </div>
          </div>
          <p className="hint">설치한 CLI 에이전트의 실행 파일을 선택하세요.</p>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className="modal-actions">
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <GuidedButton
            help="지정한 파일이 선택한 CLI인지 버전을 확인한 후 연결합니다."
            helpLabel="연결하기"
            type="submit"
            className="primary"
            disabled={busy}
          >
            {save.busy ? "확인 중…" : "연결하기"}
          </GuidedButton>
        </footer>
      </form>
    </Modal>
  );
}
