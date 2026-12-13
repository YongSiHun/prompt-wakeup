import { useState } from "react";
import { AgentCatalog, AgentRow } from "../../components/agent_catalog";
import { ConfirmButton } from "../../components/confirm_button";
import { useAppStore } from "../../stores/app_store";
import {
  cliKinds,
  type CliKind,
  type DesktopConnection,
  type InstalledApp,
} from "../../types";
import {
  desktopProvider,
  desktopProviders,
  installedPrefix,
  useDesktopAgents,
} from "./desktop_agents";
import { DesktopEditor } from "./desktop_editor";
import { DesktopReadiness } from "./desktop_readiness";

type DesktopEdit = { app?: DesktopConnection; provider?: CliKind };
type DesktopEntry = DesktopEdit & { key: string; name: string };

export function DesktopCatalog() {
  const apps = useDesktopAgents();
  const installed = useAppStore((state) => state.installedApps);
  const scanning = useAppStore((state) => state.scanningApps);
  const error = useAppStore((state) => state.appScanError);
  const scan = useAppStore((state) => state.scanApps);
  const [editing, setEditing] = useState<DesktopEdit | null>(null);

  return (
    <>
      <AgentCatalog
        title="데스크톱 에이전트"
        scanning={scanning}
        error={error}
        onScan={() => void scan()}
        onAdd={() => setEditing({})}
      >
        {catalogEntries(apps, installed).map(({ key, name, app, provider }) => (
          <DesktopRow
            key={key}
            name={name}
            app={app}
            onEdit={() => setEditing(app ? { app } : { provider })}
          />
        ))}
      </AgentCatalog>
      {editing && (
        <DesktopEditor {...editing} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function catalogEntries(
  apps: DesktopConnection[],
  installed: InstalledApp[] | null,
) {
  const names = new Map(installed?.map(({ path, name }) => [path, name]));
  const entries: DesktopEntry[] = apps.map((app) => ({
    key: app.id,
    name: app.name,
    provider: desktopProvider(names.get(app.path) ?? app.name),
    app,
  }));
  const supported = cliKinds.flatMap((provider) => {
    const [first, ...others] = entries.filter(
      (entry) => entry.provider === provider,
    );
    const key = "provider:" + provider;
    if (first) return [{ ...first, key }, ...others];
    return [{ key, name: desktopProviders[provider].label, provider }];
  });
  return [...supported, ...entries.filter((entry) => !entry.provider)];
}

function DesktopRow({
  name,
  app,
  onEdit,
}: {
  name: string;
  app?: DesktopConnection;
  onEdit: () => void;
}) {
  return (
    <AgentRow
      name={name}
      connected={Boolean(app)}
      path={app?.path}
      onConfigure={onEdit}
      secondaryAction={app && <DisconnectApp app={app} />}
    >
      {app && <DesktopReadiness app={app} compact />}
    </AgentRow>
  );
}

function DisconnectApp({ app }: { app: DesktopConnection }) {
  if (app.id.startsWith(installedPrefix)) return null;
  return (
    <ConfirmButton
      label="연결 해제"
      ariaLabel={app.name + " 연결 해제"}
      dialogTitle="앱 연결을 해제할까요?"
      name={app.name}
      description="기존 예약에는 저장 당시의 앱 설정이 적용됩니다."
      onConfirm={() => useAppStore.getState().removeDesktopApp(app.id)}
    />
  );
}
