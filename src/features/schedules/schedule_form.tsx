import { useState, type FormEvent } from "react";
import { DirectoryField } from "../../components/directory_field";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import { isCliKind, type Schedule } from "../../types";
import { CliReadiness } from "../ai_clis/cli_readiness";
import { AgentSelect } from "../ai_clis/cli_select";
import { availableClis } from "../ai_clis/cli_service";
import {
  buildInput,
  initialDraft,
  selectedCliPath,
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
  const scanning = useAppStore((state) => state.detecting);
  const { busy, error, run, clearError } = useOperation();
  const [initial] = useState(() =>
    initialDraft(schedule, useAppStore.getState().data!.settings),
  );
  const [draft, setDraft] = useState(initial);
  const cliPath = selectedCliPath(draft, clis);
  const cli = draft.agent;
  const needsConnection =
    !scanning && !cliPath && availableClis(clis).length === 0;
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
      const input = buildInput(draft, clis);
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
        <fieldset className="form-fields" disabled={busy}>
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
              clis={clis}
              value={cliPath ? cli : ""}
              emptyLabel={scanning ? "설치된 CLI 찾는 중…" : undefined}
              onChange={(agent) => {
                clearError();
                setDraft((current) => ({ ...current, agent, cliPath: "" }));
              }}
            />
          </label>
          {needsConnection && (
            <p className="hint">
              설정의 CLI 에이전트에서 사용할 CLI를 연결해 주세요.
            </p>
          )}
          <DirectoryField
            label="작업 폴더"
            hint="AI가 이 폴더에서 작업을 시작합니다. 필요한 파일이 있는 폴더를 고르세요."
            required
            value={draft.directory}
            onChange={(path) => update("directory", path)}
          />
          {cli && cliPath && (
            <>
              <code className="field-path" title={cliPath}>
                {cliPath}
              </code>
              {isCliKind(cli) && (
                <CliReadiness
                  key={cliPath}
                  kind={cli}
                  path={cliPath}
                  directory={draft.directory}
                />
              )}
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
          <p className="notice warning setup-warning">
            예약 시간에는 <strong>기기와 PromptWakeup을 켜 두세요.</strong> 절전
            중에는 실행할 수 없습니다.
          </p>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className="modal-actions">
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <button
            title="작성한 요청을 지정 시각에 실행하도록 저장합니다."
            type="submit"
            className="primary"
            disabled={busy}
          >
            {busy ? "저장 중…" : "예약 저장"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
