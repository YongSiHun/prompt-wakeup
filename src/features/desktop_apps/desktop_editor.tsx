import { useState, type FormEvent } from "react";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import type { DesktopApp, DesktopConnection, InstalledApp } from "../../types";
import {
  desktopDefaults,
  installedPrefix,
  isKnownAgent,
  isMac,
} from "./desktop_agents";
import { DesktopReadiness } from "./desktop_readiness";

const empty = desktopDefaults({ name: "", path: "" });

export function DesktopEditor({
  app,
  onClose,
  onSaved,
}: {
  app?: DesktopConnection;
  onClose: () => void;
  onSaved?: (connection: DesktopConnection) => void;
}) {
  const [draft, setDraft] = useState<DesktopApp>(app ?? empty);
  const save = useOperation();
  const browse = useOperation();
  const busy = save.busy || browse.busy;
  const error = save.error ?? browse.error;
  const changed = Object.keys(empty).some((key) => {
    const field = key as keyof DesktopApp;
    return draft[field] !== (app ?? empty)[field];
  });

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
        setDraft(desktopDefaults({ name, path }));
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
      title={app ? "데스크톱 에이전트 설정" : "데스크톱 앱 추가"}
      onClose={onClose}
      dismissDisabled={busy}
      confirmDismiss={changed}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          {app ? (
            <details className="desktop-input-settings">
              <summary>연결 앱 변경</summary>
              <InstalledPicker
                path={draft.path}
                onChoose={(entry) => setDraft(desktopDefaults(entry))}
                onBrowse={() => void chooseFile()}
              />
            </details>
          ) : (
            <InstalledPicker
              path={draft.path}
              onChoose={(entry) => setDraft(desktopDefaults(entry))}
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
            type="submit"
            className="primary"
            disabled={busy || !draft.path}
          >
            {save.busy ? "저장 중…" : "저장"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function InstalledPicker({
  path,
  onChoose,
  onBrowse,
}: {
  path: string;
  onChoose: (app: InstalledApp) => void;
  onBrowse: () => void;
}) {
  const installed = useAppStore((state) => state.installedApps);
  const scanning = useAppStore((state) => state.scanningApps);
  const error = useAppStore((state) => state.appScanError);
  const scan = useAppStore((state) => state.scanApps);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const options = (installed ?? [])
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
      <label>
        설치된 앱
        <select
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
      </label>
      <div className="actions">
        <button type="button" onClick={onBrowse}>
          파일에서 찾기
        </button>
        <button type="button" disabled={scanning} onClick={() => void scan()}>
          목록 새로고침
        </button>
      </div>
      <p className="hint">
        Gemini 같은 웹 서비스는 브라우저에서 앱으로 설치한 뒤 목록에서 찾을 수
        있습니다.
      </p>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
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
      <summary>입력 설정</summary>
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
            앱에서 새 대화를 열거나 입력란으로 이동할 때 쓰는 키를 지정할 수
            있습니다.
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
