import { GuidedButton } from "../../components/guided_button";
import { useState, type FormEvent } from "react";
import { DirectoryField } from "../../components/directory_field";
import { useOperation } from "../../hooks/use_operation";
import { useAppStore } from "../../stores/app_store";
import type { AgentValue, Settings } from "../../types";
import { CliCatalog } from "../ai_clis/cli_catalog";
import { AgentSelect } from "../ai_clis/cli_select";
import { cliLabels } from "../ai_clis/cli_service";
import {
  defaultAgent,
  isDesktopValue,
  useDesktopAgents,
} from "../desktop_apps/desktop_agents";
import { DesktopCatalog } from "../desktop_apps/desktop_catalog";
import { QuickSetup } from "../guide/quick_setup";

// UI · 기본 환경 설정과 CLI 연결
export function SettingsPanel() {
  return (
    <section className="page">
      <header className="page-heading">
        <h1 tabIndex={-1}>설정</h1>
        <QuickSetup />
      </header>
      <SettingsForm />
      <DesktopCatalog />
      <CliCatalog />
    </section>
  );
}

function savedDefaultName(settings: Settings) {
  if (settings.default_desktop_app) return "데스크톱 에이전트";
  return settings.default_cli ? cliLabels[settings.default_cli] : undefined;
}

// UI · 변경 사항이 있는 환경 설정 저장
function SettingsForm() {
  const stored = useAppStore((state) => state.data!.settings);
  const clis = useAppStore((state) => state.clis);
  const apps = useDesktopAgents();
  const [changes, setChanges] = useState<Partial<Settings>>({});
  const [saved, setSaved] = useState(false);
  const { busy, error, run, clearError } = useOperation();
  const settings = { ...stored, ...changes };
  const dirty = (Object.keys(changes) as (keyof Settings)[]).some(
    (key) => changes[key] !== stored[key],
  );

  // 입력 · 환경 설정 초안 필드 갱신
  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSaved(false);
    clearError();
    setChanges((current) => ({ ...current, [key]: value }));
  }

  function updateAgent(agent: AgentValue) {
    const desktop = isDesktopValue(agent);
    update("default_desktop_app", desktop ? agent.slice(4) : null);
    update("default_cli", desktop ? null : agent || null);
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
              apps={apps}
              clis={clis}
              value={defaultAgent(settings)}
              savedName={savedDefaultName(settings)}
              onChange={updateAgent}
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
          value={settings.default_directory}
          onChange={(path) => update("default_directory", path)}
        />
        <label className="retention-field">
          실행 기록 보관 기간
          <span className="number-field">
            <input
              type="number"
              required
              min="1"
              max="3650"
              value={settings.retention_days || ""}
              aria-describedby="retention-help"
              onChange={(event) =>
                update("retention_days", Number(event.target.value))
              }
            />
            <span aria-hidden="true">일</span>
          </span>
        </label>
        <p id="retention-help" className="hint">
          이 기간이 지나면 실행 기록과 결과 파일을 자동으로 삭제합니다.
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
        <GuidedButton
          help="기본 에이전트, 작업 폴더, 테마와 기록 보관 기간을 저장합니다."
          helpLabel="설정 저장"
          type="submit"
          className="primary"
          disabled={busy || !dirty}
        >
          {busy ? "저장 중…" : "설정 저장"}
        </GuidedButton>
      </footer>
    </form>
  );
}
