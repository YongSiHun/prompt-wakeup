import { useCallback, useEffect, useState } from "react";
import { SetupProgress } from "../../components/setup_progress";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import { cliKinds, type CliKind, type InstalledApp } from "../../types";
import { desktopProviders } from "./desktop_agents";

type Download = {
  kind: CliKind;
  app?: InstalledApp;
};

export function DesktopInstallOptions({
  provider,
  onReady,
}: {
  provider?: CliKind;
  onReady?: (app: InstalledApp) => void;
} = {}) {
  const scan = useAppStore((state) => state.scanApps);
  const [download, setDownload] = useState<Download | null>(null);
  const [checking, setChecking] = useState(false);
  const [ready, setReady] = useState(false);
  const { busy, error, run } = useOperation();

  const providers = provider ? [provider] : cliKinds;

  function open(kind: CliKind) {
    void run(async () => {
      setDownload(null);
      setReady(false);
      await tasks.openSetupPage(`${kind}_desktop`);
      setDownload({ kind });
    });
  }

  const checkInstallation = useCallback(() => {
    if (!download || download.app) return;
    void run(async () => {
      await scan();
      const { installedApps, appScanError } = useAppStore.getState();
      if (appScanError) throw new Error(appScanError);
      const app = installedApps?.find(({ name }) =>
        desktopProviders[download.kind].installed.test(name),
      );
      if (!app) return;
      await tasks.openDesktopApp(app.path);
      setDownload({ kind: download.kind, app });
    });
  }, [download, run, scan]);

  useEffect(() => {
    window.addEventListener("focus", checkInstallation);
    return () => window.removeEventListener("focus", checkInstallation);
  }, [checkInstallation]);

  function checkReadiness(app: InstalledApp) {
    void run(async () => {
      setChecking(true);
      try {
        await tasks.checkDesktopSetup(app.path, "");
        setReady(true);
        onReady?.(app);
      } finally {
        setChecking(false);
      }
    });
  }

  return (
    <div className="setup-options">
      <div className="actions">
        {providers.map((kind) => (
          <button
            key={kind}
            type="button"
            className={provider ? "primary" : undefined}
            title={
              desktopProviders[kind].label + " 공식 다운로드 페이지를 엽니다."
            }
            disabled={busy}
            onClick={() => open(kind)}
          >
            {desktopProviders[kind].label} 다운로드
          </button>
        ))}
      </div>
      {(download || busy) && (
        <SetupProgress
          step={desktopStep(download, checking || ready)}
          busy={busy}
        />
      )}
      {download && (
        <DesktopInstallNotice
          download={download}
          ready={ready}
          busy={busy}
          checkInstallation={checkInstallation}
          checkReadiness={checkReadiness}
          readyMessage={
            onReady
              ? "실행 조건을 확인했습니다. 연결하기를 누르세요."
              : "실행 조건을 확인했습니다. 새 예약에서 앱을 선택하세요."
          }
        />
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function desktopStep(download: Download | null, confirming: boolean) {
  if (confirming) return 2;
  return download?.app ? 1 : 0;
}

function DesktopInstallNotice({
  download,
  ready,
  busy,
  checkInstallation,
  checkReadiness,
  readyMessage,
}: {
  download: Download;
  ready: boolean;
  busy: boolean;
  checkInstallation: () => void;
  checkReadiness: (app: InstalledApp) => void;
  readyMessage: string;
}) {
  const app = download.app;
  if (!app) {
    return (
      <div className="actions">
        <p className="hint" role="status">
          {desktopProviders[download.kind].label} 설치를 마치고 돌아오세요.
        </p>
        <button
          type="button"
          disabled={busy}
          title="설치된 앱을 찾고 로그인할 수 있도록 엽니다."
          onClick={checkInstallation}
        >
          설치 확인
        </button>
      </div>
    );
  }
  if (ready) return <p role="status">{readyMessage}</p>;
  return (
    <>
      <p className="notice warning setup-warning" role="status">
        <strong>로그인이 필요하면</strong> 열린 {app.name}에서 로그인하세요.
        예약 시간에는 <strong>화면 잠금을 풀고</strong> 입력란을 열어 두세요.
      </p>
      <div className="actions">
        <button
          type="button"
          disabled={busy}
          title="로그인 뒤 데스크톱 실행 조건을 확인합니다."
          onClick={() => checkReadiness(app)}
        >
          준비 확인
        </button>
      </div>
    </>
  );
}
