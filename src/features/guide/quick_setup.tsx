import { useState } from "react";
import { GuidedButton } from "../../components/guided_button";
import { Modal, ModalCancelButton } from "../../components/modal";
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
        help="선택한 CLI를 설치하거나 찾아서 새 예약의 기본 에이전트로 지정합니다."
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
    <Modal title="CLI 원터치 설정" onClose={onClose} dismissDisabled={busy}>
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
          설치된 CLI를 찾거나 새로 설치해 신규 예약의 기본 AI 에이전트로
          설정합니다.
          {available ? "" : " 앱에서 설치하려면 Node.js LTS가 필요합니다."}
        </p>
        {!available && <CliInstallLinks kind={kind} />}
        {connected && (
          <>
            <p role="status">
              {cliLabels[connected.kind]}를 기본 AI 에이전트로 연결했습니다.
            </p>
            <CliReadiness
              kind={connected.kind}
              path={connected.executable_path}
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
        <ModalCancelButton
          disabled={busy}
          help="원터치 설정 창을 닫습니다. 완료한 연결은 저장됩니다."
        >
          {connected ? "완료" : "취소"}
        </ModalCancelButton>
        <GuidedButton
          className="primary"
          disabled={busy || connected !== null}
          onClick={setup}
          helpLabel="기본 에이전트로 설정"
          help="설치와 연결을 완료한 다음 선택한 CLI를 신규 예약의 기본값으로 저장합니다."
        >
          {busy ? "설치·연결 중…" : "기본 에이전트로 설정"}
        </GuidedButton>
      </footer>
    </Modal>
  );
}
