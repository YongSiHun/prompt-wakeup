import { useState } from "react";
import { AgentCatalog, AgentRow } from "../../components/agent_catalog";
import { ConfirmButton } from "../../components/confirm_button";
import { useAppStore } from "../../stores/app_store";
import {
  cliKinds,
  isCliKind,
  type AgentValue,
  type AgentId,
  type CliInfo,
} from "../../types";
import { AgentIntegrationsEditor } from "./agent_integrations_editor";
import { CliEditor } from "./cli_editor";
import { CliReadiness } from "./cli_readiness";
import { cliName } from "./cli_service";

type IntegrationTarget = { kind: AgentId; name: string };

export function CliCatalog() {
  const clis = useAppStore((state) => state.clis);
  const detecting = useAppStore((state) => state.detecting);
  const scanRevision = useAppStore((state) => state.cliScanRevision);
  const detectionError = useAppStore((state) => state.detectionError);
  const detect = useAppStore((state) => state.detect);
  const [editing, setEditing] = useState<AgentValue | null>(null);
  const [integrating, setIntegrating] = useState<IntegrationTarget | null>(
    null,
  );
  const editedCli = clis.find((cli) => cli.kind === editing);
  const kinds = [
    ...cliKinds,
    ...clis.filter((cli) => cli.custom).map((cli) => cli.kind),
  ];
  return (
    <>
      <AgentCatalog
        title="CLI 에이전트"
        scanning={detecting}
        error={detectionError}
        onScan={() => void detect()}
        onAdd={() => setEditing("")}
      >
        {kinds.map((kind) => (
          <CliRow
            key={kind}
            kind={kind}
            scanRevision={scanRevision}
            cli={clis.find((cli) => cli.kind === kind)}
            onEdit={() => setEditing(kind)}
            onIntegrations={setIntegrating}
          />
        ))}
      </AgentCatalog>
      {editing !== null && (
        <CliEditor
          kind={isCliKind(editing) ? editing : undefined}
          path={editedCli?.executable_path}
          customCli={editedCli?.custom ? editedCli : undefined}
          onClose={() => setEditing(null)}
        />
      )}
      {integrating && (
        <AgentIntegrationsEditor
          {...integrating}
          onClose={() => setIntegrating(null)}
        />
      )}
    </>
  );
}

function CliRow({
  kind,
  cli,
  onEdit,
  onIntegrations,
  scanRevision,
}: {
  kind: AgentId;
  scanRevision: number;
  cli?: CliInfo;
  onEdit: () => void;
  onIntegrations: (target: IntegrationTarget) => void;
}) {
  const name = cliName(kind, cli?.custom?.name);
  return (
    <AgentRow
      name={name}
      connected={Boolean(cli?.available)}
      path={cli?.executable_path}
      detail={cli?.available ? cli.version : cli?.validation_error}
      onConfigure={onEdit}
      secondaryAction={
        <>
          <button
            type="button"
            aria-label={name + " 스킬·MCP"}
            onClick={() => onIntegrations({ kind, name })}
          >
            스킬·MCP
          </button>
          {(cli?.managed_install || cli?.executable_path) && (
            <CliRemoval cli={cli} name={name} />
          )}
        </>
      }
    >
      {cli?.available && isCliKind(kind) && (
        <CliReadiness
          key={cli.executable_path + ":" + scanRevision}
          kind={kind}
          path={cli.executable_path}
        />
      )}
    </AgentRow>
  );
}

function CliRemoval({ cli, name }: { cli: CliInfo; name: string }) {
  const action = cli.managed_install
    ? {
        label: "설치 제거",
        dialogTitle: "CLI 설치를 제거할까요?",
        description: "PromptWakeup에서 설치한 파일과 CLI 연결을 제거합니다.",
      }
    : {
        label: "연결 해제",
        dialogTitle: "CLI 연결을 해제할까요?",
        description:
          "설치 파일은 그대로 두고 PromptWakeup에서 연결을 해제합니다.",
      };
  return (
    <ConfirmButton
      {...action}
      ariaLabel={name + " " + action.label}
      name={name}
      onConfirm={() => useAppStore.getState().uninstallCli(cli.kind)}
    />
  );
}
