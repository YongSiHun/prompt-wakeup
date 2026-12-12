import { useState, type FormEvent } from "react";
import { DirectoryField } from "../../components/directory_field";
import { Modal, ModalCancelButton } from "../../components/modal";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import type { Schedule } from "../../types";
import { CliEditor } from "../ai_clis/cli_editor";
import { CliSelect } from "../ai_clis/cli_select";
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
  const detecting = useAppStore((state) => state.detecting);
  const { busy, error, run, clearError } = useOperation();
  const [editingCli, setEditingCli] = useState(false);
  const [initial] = useState(() =>
    initialDraft(schedule, useAppStore.getState().data!.settings),
  );
  const [draft, setDraft] = useState(initial);
  const cliPath = selectedCliPath(draft, clis);
  const selectedCli = cliPath ? draft.cli : "";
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
        <fieldset className="form-fields" disabled={busy || editingCli}>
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
          <div className="cli-field">
            <label>
              AI 도구
              <CliSelect
                required
                clis={clis}
                value={selectedCli}
                allowSaved={Boolean(draft.cliPath)}
                emptyLabel={detecting ? "AI 도구 찾는 중…" : undefined}
                onChange={(cli) => {
                  clearError();
                  setDraft((current) => ({ ...current, cli, cliPath: "" }));
                }}
              />
            </label>
            <button type="button" onClick={() => setEditingCli(true)}>
              {selectedCli ? "연결 변경" : "직접 연결"}
            </button>
            {cliPath && (
              <code className="field-path" title={cliPath}>
                {cliPath}
              </code>
            )}
          </div>
          <DirectoryField
            label="작업 폴더"
            required
            value={draft.directory}
            onChange={(path) => update("directory", path)}
          />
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
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "저장 중…" : "예약 저장"}
          </button>
        </footer>
      </form>
      {editingCli && (
        <CliEditor
          kind={draft.cli || undefined}
          path={cliPath}
          onClose={() => setEditingCli(false)}
          onSaved={(cli) =>
            setDraft((current) => ({
              ...current,
              cli: cli.kind,
              cliPath: cli.executable_path,
            }))
          }
        />
      )}
    </Modal>
  );
}
