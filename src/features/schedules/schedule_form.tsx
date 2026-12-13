import { GuidedButton } from "../../components/guided_button";
import { useState, type FormEvent } from "react";
import { DirectoryField } from "../../components/directory_field";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import type {
  AgentValue,
  CliKind,
  DesktopConnection,
  Schedule,
} from "../../types";
import { CliEditor } from "../ai_clis/cli_editor";
import { CliReadiness } from "../ai_clis/cli_readiness";
import { AgentSelect } from "../ai_clis/cli_select";
import { cliLabels } from "../ai_clis/cli_service";
import {
  desktopValue,
  isDesktopValue,
  useDesktopAgents,
} from "../desktop_apps/desktop_agents";
import { DesktopEditor } from "../desktop_apps/desktop_editor";
import { DesktopReadiness } from "../desktop_apps/desktop_readiness";
import {
  buildInput,
  initialDraft,
  selectedCliPath,
  selectedDesktop,
  type ScheduleDraft,
} from "./schedule_draft";
import { ScheduleTimeField } from "./schedule_time_field";

// UI · 예약 등록 및 수정 폼
export function ScheduleForm({
  schedule,
  onClose,
}: {
  schedule?: Schedule;
  onClose: () => void;
}) {
  const clis = useAppStore((state) => state.clis);
  const scanning = useAppStore(
    (state) => state.detecting || state.scanningApps,
  );
  const { busy, error, run, clearError } = useOperation();
  const [editor, setEditor] = useState<
    "cli" | "desktop-new" | "desktop-edit" | null
  >(null);
  const apps = useDesktopAgents();
  const [initial] = useState(() =>
    initialDraft(schedule, useAppStore.getState().data!.settings),
  );
  const [draft, setDraft] = useState(initial);
  const cliPath = selectedCliPath(draft, clis);
  const desktop = selectedDesktop(draft, apps);
  const selected = availableAgent(draft.agent, desktop, cliPath);
  const cli = cliKind(draft.agent);
  const dirty = (Object.keys(initial) as (keyof ScheduleDraft)[]).some(
    (key) => initial[key] !== draft[key],
  );

  // 입력 · 예약 초안 필드 갱신
  function update<K extends keyof ScheduleDraft>(
    key: K,
    value: ScheduleDraft[K],
  ) {
    clearError();
    setDraft((current) => ({ ...current, [key]: value }));
  }

  // 작업 · 예약 입력 검증 및 저장
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const input = buildInput(draft, clis, desktop);
      await useAppStore.getState().saveSchedule(schedule?.id ?? null, input);
      onClose();
    });
  }

  return (
    <Modal
      title={schedule ? "예약 수정" : "새 예약"}
      wide
      confirmDismiss={dirty}
      dismissDisabled={busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy || Boolean(editor)}>
          <label>
            작업 이름
            <input
              required
              maxLength={100}
              value={draft.name}
              data-autofocus
              onChange={(event) => update("name", event.target.value)}
            />
          </label>
          <label>
            AI 에이전트
            <AgentSelect
              required
              apps={apps}
              clis={clis}
              value={selected}
              savedName={savedAgentName(desktop?.name, draft.cliPath, cli)}
              emptyLabel={scanning ? "설치된 에이전트 찾는 중…" : undefined}
              onChange={(agent: AgentValue) => {
                clearError();
                setDraft((current) => ({
                  ...current,
                  agent,
                  cliPath: "",
                  savedDesktop: null,
                }));
              }}
            />
          </label>
          <div className="actions">
            <GuidedButton
              help="설치한 데스크톱 앱을 찾아 이 예약에 연결할 수 있습니다."
              type="button"
              onClick={() => setEditor("desktop-new")}
            >
              데스크톱 앱 추가
            </GuidedButton>
            <GuidedButton
              help="데스크톱 앱의 입력 설정을 변경하거나 CLI를 설치·연결합니다."
              helpLabel={agentSettingsLabel(Boolean(desktop), Boolean(cliPath))}
              type="button"
              onClick={() => setEditor(desktop ? "desktop-edit" : "cli")}
            >
              {agentSettingsLabel(Boolean(desktop), Boolean(cliPath))}
            </GuidedButton>
          </div>
          {desktop ? (
            <DesktopReadiness key={desktop.id} app={desktop} />
          ) : (
            <DirectoryField
              label="작업 폴더"
              required
              value={draft.directory}
              onChange={(path) => update("directory", path)}
            />
          )}
          {cli && cliPath && (
            <>
              <code className="field-path" title={cliPath}>
                {cliPath}
              </code>
              <CliReadiness
                key={cliPath}
                kind={cli}
                path={cliPath}
                directory={draft.directory}
              />
            </>
          )}
          <label>
            요청 내용
            <textarea
              required
              rows={5}
              value={draft.prompt}
              onChange={(event) => update("prompt", event.target.value)}
              placeholder="AI에게 맡길 일을 적으세요."
            />
          </label>
          <ScheduleTimeField
            value={draft.time}
            onChange={(time) => update("time", time)}
          />
          <p className="hint">
            예약한 시간에 PromptWakeup이 꺼져 있거나 기기가 절전 중이면 작업을
            건너뜁니다.
          </p>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className="modal-actions">
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <GuidedButton
            help="작성한 요청을 지정 시각에 실행하도록 저장합니다."
            helpLabel="예약 저장"
            type="submit"
            className="primary"
            disabled={busy}
          >
            {busy ? "저장 중…" : "예약 저장"}
          </GuidedButton>
        </footer>
      </form>
      <ConnectionEditor
        editor={editor}
        cli={cli}
        cliPath={cliPath}
        desktop={desktop}
        onClose={() => setEditor(null)}
        onSaved={(target) => {
          clearError();
          setDraft((current) => ({ ...current, ...target }));
        }}
      />
    </Modal>
  );
}

function ConnectionEditor({
  editor,
  cli,
  cliPath,
  desktop,
  onClose,
  onSaved,
}: {
  editor: "cli" | "desktop-new" | "desktop-edit" | null;
  cli: CliKind | "";
  cliPath: string;
  desktop?: DesktopConnection;
  onClose: () => void;
  onSaved: (
    target: Pick<ScheduleDraft, "agent" | "cliPath" | "savedDesktop">,
  ) => void;
}) {
  if (!editor) return null;
  if (editor === "cli") {
    return (
      <CliEditor
        kind={cli || undefined}
        path={cliPath}
        onClose={onClose}
        onSaved={(connection) =>
          onSaved({
            agent: connection.kind,
            cliPath: connection.executable_path,
            savedDesktop: null,
          })
        }
      />
    );
  }
  return (
    <DesktopEditor
      app={editor === "desktop-edit" ? desktop : undefined}
      onClose={onClose}
      onSaved={(app) =>
        onSaved({ agent: desktopValue(app.id), cliPath: "", savedDesktop: app })
      }
    />
  );
}

function availableAgent(
  agent: AgentValue,
  app: DesktopConnection | undefined,
  cliPath: string,
) {
  return app || cliPath ? agent : "";
}

function cliKind(agent: AgentValue) {
  return isDesktopValue(agent) ? "" : agent;
}

function agentSettingsLabel(desktop: boolean, connectedCli: boolean) {
  if (desktop) return "입력 설정";
  return connectedCli ? "CLI 연결 변경" : "CLI 연결";
}

function savedAgentName(
  desktop: string | undefined,
  cliPath: string,
  cli: CliKind | "",
) {
  if (desktop) return desktop;
  return cliPath && cli ? cliLabels[cli] : undefined;
}
