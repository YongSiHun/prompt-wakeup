import { useId, useState, type FormEvent } from "react";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import type {
  CliKind,
  DesktopApp,
  DesktopConnection,
  InstalledApp,
} from "../../types";
import {
  desktopDefaults,
  desktopProviders,
  installedPrefix,
  isKnownAgent,
  isMac,
} from "./desktop_agents";
import { DesktopReadiness } from "./desktop_readiness";
import { DesktopInstallOptions } from "./desktop_install_options";

const empty = desktopDefaults({ name: "", path: "" });

export function DesktopEditor({
  app,
  provider,
  onClose,
  onSaved,
}: {
  app?: DesktopConnection;
  provider?: CliKind;
  onClose: () => void;
  onSaved?: (connection: DesktopConnection) => void;
}) {
  const [draft, setDraft] = useState<DesktopApp>(app ?? empty);
  const save = useOperation();
  const browse = useOperation();
  const busy = save.busy || browse.busy;
  const error = save.error ?? browse.error;
  const submitLabel = provider ? "연결하기" : "저장";
  const changed = Object.keys(empty).some((key) => {
    const field = key as keyof DesktopApp;
    return draft[field] !== (app ?? empty)[field];
  });

  function selectApp(entry: InstalledApp) {
    setDraft((current) =>
      current.path === entry.path ? current : desktopDefaults(entry),
    );
  }

  function chooseFile() {
    save.clearError();
    return browse.run(async () => {
      const path = await tasks.chooseExecutable("설치한 앱 선택");
      if (typeof path === "string") {
        const name =
          path
            .split(/[\\/]/)
            .at(-1)
            ?.replace(/\.(app|exe)$/i, "") ?? "";
        selectApp({ name, path });
      }
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void save.run(async () => {
      const id = app && !app.id.startsWith(installedPrefix) ? app.id : null;
      const connection = await useAppStore.getState().saveDesktopApp(id, draft);
      onSaved?.(connection);
      onClose();
    });
  }

  return (
    <Modal
      title={editorTitle(app, provider)}
      onClose={onClose}
      dismissDisabled={busy}
      confirmDismiss={changed}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          {provider && (
            <DesktopInstallOptions provider={provider} onReady={selectApp} />
          )}
          {app ? (
            <details className="desktop-input-settings">
              <summary title="다른 앱을 선택합니다.">연결 앱 변경</summary>
              <InstalledPicker
                path={draft.path}
                onChoose={selectApp}
                onBrowse={() => void chooseFile()}
              />
            </details>
          ) : (
            <InstalledPicker
              path={draft.path}
              provider={provider}
              onChoose={selectApp}
              onBrowse={() => void chooseFile()}
            />
          )}
          {draft.path && (
            <>
              <label>
                표시할 이름
                <input
                  required
                  maxLength={100}
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                />
              </label>
              <DesktopReadiness key={draft.path} app={draft} />
              <DesktopInputSettings app={draft} onChange={setDraft} />
            </>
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
            title="선택한 앱과 입력 설정을 저장해 예약에서 사용할 수 있게 합니다."
            type="submit"
            className="primary"
            disabled={busy || !draft.path}
          >
            {save.busy ? "저장 중…" : submitLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function editorTitle(app?: DesktopConnection, provider?: CliKind) {
  if (app) return app.name + " 설정";
  if (provider) return desktopProviders[provider].label + " 연결";
  return "데스크톱 앱 추가";
}

function InstalledPicker({
  path,
  provider,
  onChoose,
  onBrowse,
}: {
  path: string;
  provider?: CliKind;
  onChoose: (app: InstalledApp) => void;
  onBrowse: () => void;
}) {
  const appId = useId();
  const installed = useAppStore((state) => state.installedApps);
  const scanning = useAppStore((state) => state.scanningApps);
  const error = useAppStore((state) => state.appScanError);
  const scan = useAppStore((state) => state.scanApps);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const candidates = entriesForProvider(installed ?? [], provider, path);
  const options = candidates
    .filter(
      (app) => app.path === path || app.name.toLowerCase().includes(query),
    )
    .sort((a, b) => Number(isKnownAgent(b)) - Number(isKnownAgent(a)));
  const selected = options.find((app) => app.path === path);

  return (
    <>
      <label>
        앱 이름으로 검색
        <input
          type="search"
          value={search}
          data-autofocus
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="path-field">
        <label htmlFor={appId}>설치된 앱</label>
        <div className="field-row">
          <select
            id={appId}
            value={selected?.path ?? ""}
            onChange={(event) => {
              const app = options.find(
                (option) => option.path === event.target.value,
              );
              if (app) onChoose(app);
            }}
          >
            <option value="" disabled>
              {scanning ? "앱을 찾는 중…" : "앱 선택"}
            </option>
            {options.map((app) => (
              <option key={app.path} value={app.path}>
                {app.name}
              </option>
            ))}
          </select>
          <button
            title="목록에 없는 Windows 실행 파일 또는 macOS 앱을 직접 선택합니다."
            type="button"
            onClick={onBrowse}
          >
            파일 선택
          </button>
        </div>
      </div>
      <div className="actions">
        <button
          title="설치를 완료한 앱이 보이지 않을 때 설치 목록을 새로 읽습니다."
          type="button"
          disabled={scanning}
          onClick={() => void scan()}
        >
          다시 찾기
        </button>
      </div>
      {!provider && (
        <details className="desktop-input-settings">
          <summary title="지원하는 데스크톱 앱의 공식 다운로드를 표시합니다.">
            데스크톱 앱 다운로드
          </summary>
          <DesktopInstallOptions />
        </details>
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function entriesForProvider(
  installed: InstalledApp[],
  provider: CliKind | undefined,
  path: string,
) {
  if (!provider) return installed;
  return installed.filter(
    (app) =>
      app.path === path || desktopProviders[provider].installed.test(app.name),
  );
}

function DesktopInputSettings({
  app,
  onChange,
}: {
  app: DesktopApp;
  onChange: (app: DesktopApp) => void;
}) {
  return (
    <details className="desktop-input-settings">
      <summary title="대상 창과 입력 단축키를 설정합니다.">입력 설정</summary>
      <div className="form-fields">
        <label>
          창 제목에 포함된 글자
          <input
            value={app.window_title}
            maxLength={160}
            onChange={(event) =>
              onChange({ ...app, window_title: event.target.value })
            }
          />
          <span className="hint">
            같은 앱의 여러 창 중 하나를 지정할 때 입력하세요.
          </span>
        </label>
        <label>
          입력란을 여는 단축키
          <input
            value={app.prepare_shortcut}
            placeholder={isMac ? "예) Cmd+N" : "예) Ctrl+N"}
            maxLength={80}
            onChange={(event) =>
              onChange({ ...app, prepare_shortcut: event.target.value })
            }
          />
          <span className="hint">
            앱에서 새 대화를 열거나 입력란으로 이동하는 키입니다.
          </span>
        </label>
        <label>
          요청을 보내는 키
          <input
            value={app.send_shortcut}
            maxLength={80}
            onChange={(event) =>
              onChange({ ...app, send_shortcut: event.target.value })
            }
          />
          <span className="hint">
            Enter가 기본입니다. 비워 두면 요청을 입력란에 적어 둡니다.
          </span>
        </label>
      </div>
    </details>
  );
}
