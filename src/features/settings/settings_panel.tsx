import { useState, type FormEvent } from "react";
import { DirectoryField } from "../../components/directory_field";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import type { Settings } from "../../types";
import { CliCatalog } from "../ai_clis/cli_catalog";
import { AgentSelect } from "../ai_clis/cli_select";
import { availableClis } from "../ai_clis/cli_service";
import { QuickSetup } from "./quick_setup";

// UI · 기본 환경 설정과 CLI 연결
export function SettingsPanel() {
  return (
    <section className="page">
      <header className="page-heading">
        <h1 tabIndex={-1}>설정</h1>
        <QuickSetup />
      </header>
      <SettingsForm />
      <CliCatalog />
    </section>
  );
}

type SettingsDraft = Omit<Settings, "retention_days"> & {
  retention_days: number | null;
};

// UI · 변경 사항이 있는 환경 설정 저장
function SettingsForm() {
  const stored = useAppStore((state) => state.data!.settings);
  const clis = useAppStore((state) => state.clis);
  const [changes, setChanges] = useState<Partial<SettingsDraft>>({});
  const [saved, setSaved] = useState(false);
  const { busy, error, run, clearError } = useOperation();
  const settings = {
    ...stored,
    ...changes,
    retention_days: changes.retention_days ?? stored.retention_days,
  };
  const chosen = changes.default_cli;
  if (chosen && !availableClis(clis).some((cli) => cli.kind === chosen)) {
    settings.default_cli = stored.default_cli;
  }
  const dirty = (Object.keys(changes) as (keyof Settings)[]).some(
    (key) => settings[key] !== stored[key],
  );

  // 입력 · 환경 설정 초안 필드 갱신
  function update<K extends keyof SettingsDraft>(
    key: K,
    value: SettingsDraft[K],
  ) {
    setSaved(false);
    clearError();
    setChanges((current) => ({ ...current, [key]: value }));
  }

  // 설정 · 환경 설정 저장과 상태 표시
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    void run(async () => {
      await useAppStore.getState().saveSettings(settings);
      setChanges({});
      setSaved(true);
    });
  }

  return (
    <form className="panel settings-form" onSubmit={submit}>
      <header className="panel-heading">
        <h2>기본 설정</h2>
      </header>
      <fieldset className="form-fields" disabled={busy}>
        <div className="field-grid">
          <label>
            기본 AI 에이전트
            <AgentSelect
              clis={clis}
              value={settings.default_cli ?? ""}
              onChange={(agent) => update("default_cli", agent || null)}
              emptyLabel="선택 안 함"
            />
          </label>
          <label>
            화면 색상
            <select
              value={settings.theme}
              onChange={(event) =>
                update("theme", event.target.value as Settings["theme"])
              }
            >
              <option value="system">기기 설정 따르기</option>
              <option value="light">밝게</option>
              <option value="dark">어둡게</option>
            </select>
          </label>
        </div>
        <DirectoryField
          label="기본 작업 폴더"
          hint="새 예약을 만들 때 이 폴더가 자동으로 입력됩니다."
          value={settings.default_directory}
          onChange={(path) => update("default_directory", path)}
        />
        <label className="retention-field">
          실행 기록 보관 기간
          <span className="number-field">
            <input
              type="number"
              min="1"
              max="3650"
              value={
                changes.retention_days === null ? "" : settings.retention_days
              }
              placeholder={String(stored.retention_days)}
              aria-describedby="retention-help"
              onChange={(event) =>
                update(
                  "retention_days",
                  event.target.value === "" ? null : event.target.valueAsNumber,
                )
              }
            />
            <span aria-hidden="true">일</span>
          </span>
        </label>
        <p id="retention-help" className="hint">
          비워 두면 현재 보관 기간을 사용합니다. 이 기간이 지나면 실행 기록과
          결과 파일을 삭제합니다.
        </p>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </fieldset>
      <footer className="panel-actions">
        {saved && (
          <span role="status" className="save-feedback">
            설정을 저장했습니다.
          </span>
        )}
        <button
          title="기본 에이전트, 작업 폴더, 테마와 기록 보관 기간을 저장합니다."
          type="submit"
          className="primary"
          disabled={busy || !dirty}
        >
          {busy ? "저장 중…" : "설정 저장"}
        </button>
      </footer>
    </form>
  );
}
