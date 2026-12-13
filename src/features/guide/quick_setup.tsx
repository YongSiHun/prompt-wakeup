import { useState } from "react";
import { GuidedButton } from "../../components/guided_button";
import { Modal, ModalCancelButton } from "../../components/modal";
import { SetupProgress } from "../../components/setup_progress";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliInfo, type CliKind } from "../../types";
import { CliInstallLinks } from "../ai_clis/cli_install_links";
import { CliReadiness } from "../ai_clis/cli_readiness";
import { cliLabels } from "../ai_clis/cli_service";

export function QuickSetup() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <GuidedButton
        className="primary"
        onClick={() => setOpen(true)}
        help="CLI를 설치하고 새 예약의 기본 에이전트로 지정합니다."
      >
        원터치 설정
      </GuidedButton>
      {open && <QuickSetupDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function QuickSetupDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<CliKind>(
    () => useAppStore.getState().data?.settings.default_cli ?? "codex",
  );
  const [connected, setConnected] = useState<CliInfo | null>(null);
  const available = useAppStore((state) =>
    state.clis.some((cli) => cli.kind === kind && cli.available),
  );
  const { busy, error, run, clearError } = useOperation();

  function setup() {
    void run(async () => {
      setConnected(await useAppStore.getState().installCli(kind, true));
    });
  }

  return (
    <Modal title="원터치 설정" onClose={onClose} dismissDisabled={busy}>
      <fieldset className="form-fields" disabled={busy}>
        <label>
          기본으로 사용할 CLI
          <select
            value={kind}
            data-autofocus
            onChange={(event) => {
              setKind(event.target.value as CliKind);
              setConnected(null);
              clearError();
            }}
          >
            {cliKinds.map((item) => (
              <option key={item} value={item}>
                {cliLabels[item]}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          선택한 에이전트를 새 예약의 기본값으로 저장합니다.
          {!available && " 설치에는 Node.js LTS가 필요합니다."}
        </p>
        {!available && <CliInstallLinks kind={kind} />}
        {busy && !connected && <SetupProgress step={0} busy />}
        {connected && (
          <>
            <p role="status">
              {cliLabels[connected.kind]}를 기본 AI 에이전트로 연결했습니다.
            </p>
            <CliReadiness
              kind={connected.kind}
              path={connected.executable_path}
              setup
            />
          </>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </fieldset>
      <footer className="modal-actions">
        {connected ? (
          <ModalCancelButton
            className="primary"
            title="원터치 설정을 마칩니다."
          >
            완료
          </ModalCancelButton>
        ) : (
          <>
            <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
            <button
              title="CLI를 설치하고 기본 에이전트로 저장합니다."
              type="button"
              className="primary"
              disabled={busy}
              onClick={setup}
            >
              {busy ? "설치·연결 중…" : "기본 에이전트로 설정"}
            </button>
          </>
        )}
      </footer>
    </Modal>
  );
}
