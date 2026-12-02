import { tasks } from "../../services/tasks";
import { DirectoryField } from "../../components/directory_field";
import { CliCatalog } from "../ai_clis/cli_catalog";
import { useState } from "react";
import { useAppStore } from "../../stores/app_store";
import { CliSelect } from "../ai_clis/cli_select";
import { availableClis } from "../ai_clis/cli_service";
import type { Settings } from "../../types";
// UI: 기본 설정·CLI.
export function SettingsPanel() {
  const store = useAppStore.getState();
  const clis = useAppStore((state) => state.clis);
  const busy = useAppStore((state) => state.busy);
  const [settings, setSettings] = useState<Settings>(store.data!.settings);
  const defaultCli = availableClis(clis).some(
    (cli) => cli.kind === settings.default_cli,
  )
    ? settings.default_cli
    : null;
  const [saved, setSaved] = useState(false);
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSaved(false);
    setSettings((current) => ({ ...current, [key]: value }));
  };
  return (
    <section className="settings">
      <form
        className="settings-section"
        onSubmit={async (event) => {
          event.preventDefault();
          setSaved(false);
          setSaved(
            await tasks.saveSettings({ ...settings, default_cli: defaultCli }),
          );
        }}
      >
        <div className="section-heading">
          <h2>기본 설정</h2>
        </div>
        <fieldset disabled={busy}>
          <label>
            기본 AI CLI
            <CliSelect
              clis={clis}
              value={defaultCli ?? ""}
              onChange={(cli) => update("default_cli", cli || null)}
              emptyLabel="선택 안 함"
            />
          </label>
          <DirectoryField
            label="기본 작업 폴더"
            value={settings.default_directory}
            onChange={(path) => update("default_directory", path)}
          />
          <div className="grid">
            <label>
              테마
              <select
                value={settings.theme}
                onChange={(event) =>
                  update("theme", event.target.value as Settings["theme"])
                }
              >
                <option value="system">시스템</option>
                <option value="light">라이트</option>
                <option value="dark">다크</option>
              </select>
            </label>
            <label>
              실행 이력 보관 기간(일)
              <input
                type="number"
                required
                min="1"
                max="3650"
                value={settings.retention_days || ""}
                onChange={(event) =>
                  update("retention_days", Number(event.target.value))
                }
              />
            </label>
          </div>
        </fieldset>
        <button className="primary" disabled={busy} type="submit">
          설정 저장
        </button>
        {saved && (
          <span role="status" className="save-feedback">
            설정을 저장했습니다.
          </span>
        )}
      </form>
      <CliCatalog
        clis={clis}
        busy={busy}
        onDetect={() => void store.detect()}
      />
    </section>
  );
}
