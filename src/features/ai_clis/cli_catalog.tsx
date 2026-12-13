import { useState } from "react";
import { AgentCatalog, AgentRow } from "../../components/agent_catalog";
import { ConfirmButton } from "../../components/confirm_button";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliInfo, type CliKind } from "../../types";
import { CliEditor } from "./cli_editor";
import { CliReadiness } from "./cli_readiness";
import { cliLabels } from "./cli_service";

export function CliCatalog() {
  const clis = useAppStore((state) => state.clis);
  const detecting = useAppStore((state) => state.detecting);
  const detectionError = useAppStore((state) => state.detectionError);
  const detect = useAppStore((state) => state.detect);
  const [editing, setEditing] = useState<CliKind | "" | null>(null);
  return (
    <>
      <AgentCatalog
        title="CLI 에이전트"
        scanning={detecting}
        error={detectionError}
        onScan={() => void detect()}
        onAdd={() => setEditing("")}
      >
        {cliKinds.map((kind) => (
          <CliRow
            key={kind}
            kind={kind}
            cli={clis.find((cli) => cli.kind === kind)}
            onEdit={() => setEditing(kind)}
          />
        ))}
      </AgentCatalog>
      {editing !== null && (
        <CliEditor
          kind={editing || undefined}
          path={clis.find((cli) => cli.kind === editing)?.executable_path}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function CliRow({
  kind,
  cli,
  onEdit,
}: {
  kind: CliKind;
  cli?: CliInfo;
  onEdit: () => void;
}) {
  const name = cliLabels[kind];
  return (
    <AgentRow
      name={name}
      connected={Boolean(cli?.available)}
      path={cli?.executable_path}
      detail={cli?.available ? cli.version : cli?.validation_error}
      onConfigure={onEdit}
      secondaryAction={
        cli?.managed_install && (
          <ConfirmButton
            label="설치 제거"
            ariaLabel={name + " 설치 제거"}
            name={name}
            dialogTitle="CLI 설치를 제거할까요?"
            description="PromptWakeup에서 설치한 CLI를 제거합니다. 이 CLI를 쓰는 예약은 먼저 변경해 주세요."
            onConfirm={() => useAppStore.getState().uninstallCli(kind)}
          />
        )
      }
    >
      {cli?.available && (
        <CliReadiness
          key={cli.executable_path}
          kind={kind}
          path={cli.executable_path}
        />
      )}
    </AgentRow>
  );
}
