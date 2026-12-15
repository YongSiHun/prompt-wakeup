import { useId, useState, type FormEvent } from "react";
import { HelpTip } from "../../components/guided_button";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import type { Schedule, ScheduleInput } from "../../types";
import { ScheduleAgentsField } from "./schedule_agents_field";
import { ScheduleDirectoriesField } from "./schedule_directories_field";
import {
  buildInput,
  initialDraft,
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
  const feedback = useFieldFeedback(inputError);
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft);

  function update<K extends keyof ScheduleDraft>(
    field: K,
    value: ScheduleDraft[K],
  ) {
    clearError();
    setInputError(null);
    setDraft((current) => ({ ...current, [field]: value }));
  }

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
                {...feedback.attributes("name")}
                placeholder="새 예약 작업"
                value={draft.name}
                data-autofocus
                onChange={(event) => update("name", event.target.value)}
              />
            </label>
            {feedback.alert("name")}
          </div>
          <div>
            <ScheduleAgentsField
              {...feedback.attributes("agents")}
              agents={draft.agents}
              clis={clis}
              scanning={scanning}
              onChange={(agents) => update("agents", agents)}
            />
            {feedback.alert("agents")}
          </div>
          <ScheduleDirectoriesField
            directory={draft.directory}
            additional={draft.additionalDirectories}
            error={feedback.message("directory")}
            onDirectory={(directory) => update("directory", directory)}
            onAdditional={(paths) => update("additionalDirectories", paths)}
          />
          <WorkspacePermissions draft={draft} onChange={update} />
          <div>
            <label>
              요청 내용
              <textarea
                {...feedback.attributes("prompt")}
                required
                rows={5}
                value={draft.prompt}
                onChange={(event) => update("prompt", event.target.value)}
                placeholder="어떤 작업을 맡길까요?"
              />
            </label>
            {feedback.alert("prompt")}
          </div>
          <ScheduleTimeField
            {...feedback.attributes("time")}
            value={draft.time}
            onChange={(time) => update("time", time)}
          />
          {feedback.alert("time")}
          <p className="hint">실행 시각까지 기기와 PromptWakeup을 켜 두세요.</p>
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

function WorkspacePermissions({
  draft,
  onChange,
}: {
  draft: ScheduleDraft;
  onChange: (
    field: "approveEdits" | "trustGeminiWorkspace",
    checked: boolean,
  ) => void;
}) {
  const gemini = draft.agents.some((agent) => agent.cli === "gemini");
  const claude = draft.agents.some((agent) => agent.cli === "claude");
  const enabled = draft.approveEdits || (gemini && draft.trustGeminiWorkspace);
  const [expanded, setExpanded] = useState(enabled);
  if (!gemini && !claude) return null;
  return (
    <details
      className="permission-panel"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>{claude ? "실행 권한" : "Gemini 실행 권한"}</summary>
      <div className="schedule-permissions">
        <div className="field-label-row">
          <label className="schedule-checkbox">
            <input
              type="checkbox"
              checked={draft.approveEdits}
              onChange={(event) =>
                onChange("approveEdits", event.target.checked)
              }
            />
            파일 편집 자동 승인
          </label>
          <HelpTip
            label="파일 편집 자동 승인"
            text="Claude와 Gemini가 예약 실행 중 파일을 수정할 때 승인 요청을 생략합니다. 검토 없이 파일을 수정해도 되는 작업에만 켜세요."
          />
        </div>
        {gemini && (
          <div className="field-label-row">
            <label className="schedule-checkbox">
              <input
                type="checkbox"
                checked={draft.trustGeminiWorkspace}
                onChange={(event) =>
                  onChange("trustGeminiWorkspace", event.target.checked)
                }
              />
              Gemini 작업 폴더 신뢰
            </label>
            <HelpTip
              label="Gemini 작업 폴더 신뢰"
              text="이 예약을 실행하는 동안 Gemini가 기본 작업 폴더의 설정을 신뢰합니다. 출처와 내용을 확인한 폴더에서만 켜세요."
            />
          </div>
        )}
      </div>
    </details>
  );
}

function useFieldFeedback(error: ScheduleInputError | null) {
  const id = useId();
  type Field = ScheduleInputError["field"];

  function message(field: Field) {
    return error?.field === field ? error.message : undefined;
  }

  function attributes(field: Field) {
    const invalid = error?.field === field;
    return {
      name: field,
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? id + "-" + field : undefined,
    };
  }

  function alert(field: Field) {
    const text = message(field);
    return (
      text && (
        <p id={id + "-" + field} className="field-error" role="alert">
          {text}
        </p>
      )
    );
  }

  return { message, attributes, alert };
}

function focusInvalidField(
  form: HTMLFormElement,
  field: ScheduleInputError["field"],
) {
  const control = form.elements.namedItem(field);
  if (control instanceof HTMLFieldSetElement) {
    const input =
      control.querySelector<HTMLElement>("input:invalid") ??
      control.querySelector<HTMLElement>("select, input, button");
    input?.focus();
  } else if (control instanceof HTMLElement) {
    control.focus();
  }
}
