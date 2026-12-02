import { tasks } from "../../services/tasks";
import { useState, type FormEvent } from "react";
import { Modal, ModalCancelButton } from "../../components/modal";
import { DirectoryField } from "../../components/directory_field";
import { useCliPicker } from "../../hooks/use_cli_picker";
import { useAppStore } from "../../stores/app_store";
import type { Schedule } from "../../types";
import { CliSelect } from "../ai_clis/cli_select";
import { CliEditor } from "../ai_clis/cli_editor";
import { availableClis } from "../ai_clis/cli_service";
import { ScheduleTimeField } from "./schedule_time_field";
import { initialDraft, buildInput, type ScheduleDraft } from "./schedule_draft";

// UI: 예약 입력·저장.
export function ScheduleForm({
  schedule,
  onClose,
}: {
  schedule?: Schedule;
  onClose: () => void;
}) {
  const settings = useAppStore((state) => state.data!.settings);
  const clis = useAppStore((state) => state.clis);
  const { picking, chooseCli } = useCliPicker();
  const busy = useAppStore((state) => state.busy) || picking;
  const [addingCli, setAddingCli] = useState(false);
  const [initial] = useState(() => {
    const initial = initialDraft(schedule, settings);
    if (
      !schedule &&
      !availableClis(clis).some((cli) => cli.kind === initial.cli)
    )
      initial.cli = "";
    return initial;
  });
  const [draft, setDraft] = useState(initial);
  const dirty = (Object.keys(initial) as (keyof ScheduleDraft)[]).some(
    (key) => initial[key] !== draft[key],
  );
  const update = <K extends keyof ScheduleDraft>(
    key: K,
    value: ScheduleDraft[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));
  // IPC: 입력 검증·저장.
  async function submit(event: FormEvent) {
    event.preventDefault();
    const store = useAppStore.getState();
    try {
      const saved = await tasks.saveSchedule(
        schedule?.id ?? null,
        buildInput(draft, clis),
      );
      if (saved) onClose();
    } catch (error) {
      store.setError(String(error));
    }
  }
  return (
    <Modal
      title={schedule ? "예약 수정" : "새 프롬프트 예약"}
      confirmDismiss={dirty}
      dismissDisabled={busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            작업 이름
            <input
              required
              maxLength={100}
              value={draft.name}
              onChange={(event) => update("name", event.target.value)}
              autoFocus
            />
          </label>
          <label>
            AI CLI
            <CliSelect
              required
              disabled={busy}
              clis={clis}
              value={draft.cli}
              path={draft.cliPath}
              onChange={(cli) =>
                setDraft((current) => ({ ...current, cli, cliPath: "" }))
              }
            />
          </label>
          <div className="executable-path">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (!draft.cli) {
                  setAddingCli(true);
                  return;
                }
                const cli = await chooseCli(draft.cli);
                if (cli) update("cliPath", cli.executable_path);
              }}
            >
              AI CLI 실행 파일 선택
            </button>
          </div>
          <DirectoryField
            label="작업 폴더"
            required
            value={draft.directory}
            onChange={(path) => update("directory", path)}
          />
          <label>
            프롬프트
            <textarea
              required
              rows={7}
              onInvalid={(event) =>
                event.currentTarget.setCustomValidity("프롬프트를 작성하세요")
              }
              onInput={(event) => event.currentTarget.setCustomValidity("")}
              value={draft.prompt}
              onChange={(event) => update("prompt", event.target.value)}
              placeholder="예약 시간에 CLI가 처리할 작업을 입력하세요."
            />
          </label>
          <ScheduleTimeField
            value={draft.time}
            onChange={(time) => update("time", time)}
          />

          <p className="hint">
            프롬프트는 이 기기에 저장됩니다. 절전 중 예약 시각이 지나면 해당
            작업은 건너뜁니다.
          </p>
        </fieldset>
        <footer>
          <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
          <button className="primary" disabled={busy}>
            예약 저장
          </button>
        </footer>
      </form>
      {addingCli && (
        <CliEditor
          onClose={() => setAddingCli(false)}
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
