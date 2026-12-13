import { useId, useState, type FormEvent } from "react";
import { DirectoryField } from "../../components/directory_field";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import { isCliKind, type Schedule, type ScheduleInput } from "../../types";
import { CliReadiness } from "../ai_clis/cli_readiness";
import { AgentSelect } from "../ai_clis/cli_select";
import { availableClis } from "../ai_clis/cli_service";
import {
  buildInput,
  initialDraft,
  selectedCliPath,
  ScheduleInputError,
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
  const [inputError, setInputError] = useState<ScheduleInputError | null>(null);
  const errorId = useId();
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
    setInputError((previous) => (previous?.field === key ? null : previous));
    setDraft((current) => ({
      ...current,
      cliPath: key === "agent" ? "" : current.cliPath,
      [key]: value,
    }));
  }

  function fieldMessage(field: ScheduleInputError["field"]) {
    return inputError?.field === field ? inputError.message : undefined;
  }

  function fieldAttributes(field: ScheduleInputError["field"]) {
    const invalid = inputError?.field === field;
    return {
      name: field,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? errorId + "-" + field : undefined,
    };
  }

  function fieldAlert(field: ScheduleInputError["field"]) {
    const message = fieldMessage(field);
    return (
      message && (
        <p id={errorId + "-" + field} className="field-error" role="alert">
          {message}
        </p>
      )
    );
  }

  // 작업 · 예약 입력 검증 및 저장
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    let input: ScheduleInput;
    try {
      input = buildInput(draft, clis);
    } catch (cause) {
      if (cause instanceof ScheduleInputError) {
        setInputError(cause);
        focusInvalidField(event.currentTarget, cause.field);
      } else {
        void run(async () => {
          throw cause;
        });
      }
      return;
    }
    setInputError(null);
    void run(async () => {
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
      <form onSubmit={submit} noValidate>
        <fieldset className="form-fields" disabled={busy}>
          <div>
            <label>
              작업 이름
              <input
                {...fieldAttributes("name")}
                placeholder="새 예약 작업"
                value={draft.name}
                data-autofocus
                onChange={(event) => update("name", event.target.value)}
              />
            </label>
            {fieldAlert("name")}
          </div>
          <div className="setup-options">
            <label>
              AI 에이전트
              <AgentSelect
                {...fieldAttributes("agent")}
                required
                clis={clis}
                value={cliPath ? cli : ""}
                emptyLabel={scanning ? "설치된 CLI 찾는 중…" : undefined}
                onChange={(agent) => update("agent", agent)}
              />
            </label>
            {fieldAlert("agent")}
            {needsConnection && !fieldMessage("agent") && (
              <p className="hint">
                설정의 CLI 에이전트에서 사용할 CLI를 연결해 주세요.
              </p>
            )}
            {cli && cliPath && (
              <>
                <p className="hint field-path" title={cliPath}>
                  CLI 실행 파일 <code>{cliPath}</code>
                </p>
                {isCliKind(cli) && (
                  <CliReadiness
                    key={cli + ":" + cliPath}
                    kind={cli}
                    path={cliPath}
                    compact
                  />
                )}
              </>
            )}
          </div>
          <DirectoryField
            label="작업 폴더"
            hint="AI가 이 폴더에서 작업을 시작합니다."
            name="directory"
            required
            validationError={fieldMessage("directory")}
            value={draft.directory}
            onChange={(path) => update("directory", path)}
          />

          <div>
            <label>
              요청 내용
              <textarea
                {...fieldAttributes("prompt")}
                required
                rows={5}
                value={draft.prompt}
                onChange={(event) => update("prompt", event.target.value)}
                placeholder="AI에게 맡길 일을 적으세요."
              />
            </label>
            {fieldAlert("prompt")}
          </div>
          <ScheduleTimeField
            {...fieldAttributes("time")}
            value={draft.time}
            onChange={(time) => update("time", time)}
          />
          {fieldAlert("time")}
          <p className="hint">
            예약 시간에 기기와 PromptWakeup이 켜져 있어야 실행됩니다.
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

function focusInvalidField(
  form: HTMLFormElement,
  field: ScheduleInputError["field"],
) {
  const control = form.elements.namedItem(field);
  if (control instanceof HTMLFieldSetElement) {
    const input =
      control.querySelector<HTMLInputElement>("input:invalid") ??
      control.querySelector<HTMLInputElement>("input");
    input?.focus();
  } else if (control instanceof HTMLElement) {
    control.focus();
  }
}
