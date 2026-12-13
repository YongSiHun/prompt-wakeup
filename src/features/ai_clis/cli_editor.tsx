import { useId, useState, type FormEvent } from "react";
import { GuidedButton } from "../../components/guided_button";
import { Modal, ModalCancelButton } from "../../components/modal";
import { SetupProgress } from "../../components/setup_progress";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import {
  cliKinds,
  isCliKind,
  type AgentId,
  type CliInfo,
  type CliKind,
} from "../../types";
import { cliLabels } from "./cli_service";
import { CliInstallLinks } from "./cli_install_links";
import { CliReadiness } from "./cli_readiness";

type CliChoice = CliKind | "custom" | "";

function customId(kind: AgentId | undefined) {
  return kind && !isCliKind(kind) ? kind : null;
}

function connectionLabels(
  kind: CliKind | undefined,
  path: string,
  customName: string,
) {
  if (customName) return { title: customName + " 설정", submitLabel: "저장" };
  if (!kind) return { title: "CLI 에이전트 연결", submitLabel: "연결하기" };
  if (path) return { title: cliLabels[kind] + " 설정", submitLabel: "저장" };
  return { title: cliLabels[kind] + " 연결", submitLabel: "연결하기" };
}

// UI · CLI 실행 파일 연결 폼
export function CliEditor({
  kind: initialKind,
  path: initialPath = "",
  customCli,
  onClose,
}: {
  kind?: CliKind;
  path?: string;
  customCli?: CliInfo;
  onClose: () => void;
}) {
  const pathId = useId();
  const [initial] = useState(() => {
    const choice: CliChoice = customCli ? "custom" : (initialKind ?? "");
    return {
      choice,
      path: initialPath,
      name: customCli?.custom?.name ?? "",
      argumentsText: customCli?.custom?.arguments.join("\n") ?? "",
      customId: customId(customCli?.kind),
    };
  });
  const [kind, setKind] = useState<CliChoice>(initial.choice);
  const [path, setPath] = useState(initial.path);
  const [name, setName] = useState(initial.name);
  const [argumentsText, setArgumentsText] = useState(initial.argumentsText);
  const [connected, setConnected] = useState<CliInfo | null>(null);
  const builtin = isCliKind(kind) ? kind : null;
  const available = useAppStore((state) =>
    state.clis.some((cli) => cli.kind === kind && cli.available),
  );
  const save = useOperation();
  const browse = useOperation();
  const install = useOperation();
  const busy = save.busy || browse.busy || install.busy;
  const error = install.error ?? save.error ?? browse.error;
  const { title, submitLabel } = connectionLabels(
    initialKind,
    initial.path,
    initial.name,
  );
  const dirty =
    kind !== initial.choice ||
    path !== initial.path ||
    name !== initial.name ||
    argumentsText !== initial.argumentsText;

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
    if (!builtin) return;
    save.clearError();
    browse.clearError();
    void install.run(async () => {
      const cli = await useAppStore.getState().installCli(builtin);
      setConnected(cli);
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    browse.clearError();
    install.clearError();
    void save.run(async () => {
      if (!kind) throw new Error("연결할 CLI 에이전트를 선택하세요.");
      if (!path.trim()) throw new Error("연결할 파일을 선택하세요.");
      const store = useAppStore.getState();
      if (kind === "custom") {
        await store.registerCustomCli(initial.customId, {
          name: name.trim(),
          executable_path: path.trim(),
          arguments: argumentsText
            .split(/\r?\n/)
            .map((argument) => argument.trim())
            .filter(Boolean),
        });
      } else {
        await store.registerCli(kind, path);
      }
      onClose();
    });
  }

  if (connected && isCliKind(connected.kind)) {
    return (
      <Modal key="connected" title={title} onClose={onClose}>
        <div className="modal-message">
          <CliReadiness
            kind={connected.kind}
            path={connected.executable_path}
            setup
          />
        </div>
        <footer className="modal-actions">
          <ModalCancelButton className="primary" data-autofocus>
            완료
          </ModalCancelButton>
        </footer>
      </Modal>
    );
  }

  return (
    <Modal
      title={title}
      confirmDismiss={dirty}
      dismissDisabled={busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          {!initial.choice && (
            <label>
              AI 에이전트
              <select
                required
                value={kind}
                data-autofocus
                onChange={(event) => setKind(event.target.value as CliChoice)}
              >
                <option value="">CLI 에이전트 선택</option>
                {cliKinds.map((name) => (
                  <option key={name} value={name}>
                    {cliLabels[name]}
                  </option>
                ))}
                <option value="custom">직접 입력</option>
              </select>
            </label>
          )}
          {builtin && !available && (
            <div className="setup-options">
              <GuidedButton
                className="primary"
                onClick={installSelected}
                help="설치된 CLI를 먼저 찾고 필요하면 공식 패키지를 설치합니다."
                helpLabel="설치하고 연결"
              >
                {install.busy ? "설치 중…" : "설치하고 연결"}
              </GuidedButton>
              {install.busy && <SetupProgress step={0} busy />}
              <CliInstallLinks kind={builtin} />
              <p className="hint">설치에는 Node.js LTS가 필요합니다.</p>
            </div>
          )}
          {kind === "custom" && (
            <label>
              에이전트 이름
              <input
                maxLength={100}
                placeholder="비워 두면 파일 이름 사용"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          )}
          <div className="path-field">
            <label htmlFor={pathId}>파일 위치</label>
            <div className="field-row">
              <input
                required
                id={pathId}
                value={path}
                title={path}
                data-autofocus={Boolean(initial.choice) || undefined}
                spellCheck={false}
                onChange={(event) => {
                  save.clearError();
                  browse.clearError();
                  setPath(event.target.value);
                }}
                placeholder="파일 위치 붙여넣기"
              />
              <button
                title="설치한 CLI의 실행 파일을 파일 선택 창에서 고릅니다."
                type="button"
                onClick={() => void chooseFile()}
              >
                파일 선택
              </button>
            </div>
          </div>
          {kind === "custom" && (
            <div className="cli-arguments">
              <label>
                실행 인수 (선택)
                <textarea
                  value={argumentsText}
                  onChange={(event) => setArgumentsText(event.target.value)}
                  rows={3}
                  aria-describedby={pathId + "-stdin"}
                />
              </label>
              <p className="hint" id={pathId + "-stdin"}>
                인수는 한 줄에 하나씩 입력하세요. CLI는 표준 입력으로 요청을
                받아야 합니다.
              </p>
            </div>
          )}
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className="modal-actions">
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <button
            title="선택한 실행 파일을 확인하고 CLI 에이전트로 연결합니다."
            type="submit"
            className="primary"
            disabled={busy}
          >
            {save.busy ? "확인 중…" : submitLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
