import type { AgentValue, CliInfo, DesktopConnection } from "../../types";
import { desktopValue } from "../desktop_apps/desktop_agents";
import { availableClis, cliLabels } from "./cli_service";

export function AgentSelect({
  apps,
  clis,
  value,
  savedName,
  onChange,
  required,
  emptyLabel = "AI 에이전트 선택",
}: {
  apps: DesktopConnection[];
  clis: CliInfo[];
  value: AgentValue;
  savedName?: string;
  onChange: (value: AgentValue) => void;
  required?: boolean;
  emptyLabel?: string;
}) {
  const desktops = apps.map((app) => ({
    value: desktopValue(app.id),
    name: app.name,
  }));
  const terminals = availableClis(clis).map(({ kind }) => ({
    value: kind,
    name: cliLabels[kind],
  }));
  const options = [...desktops, ...terminals];
  const showSaved =
    value && savedName && !options.some((item) => item.value === value);
  return (
    <select
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value as AgentValue)}
    >
      <option value="">{emptyLabel}</option>
      {showSaved && <option value={value}>{savedName} · 저장된 선택</option>}
      <AgentOptions label="데스크톱 에이전트" options={desktops} />
      <AgentOptions label="CLI 에이전트" options={terminals} />
    </select>
  );
}

function AgentOptions({
  label,
  options,
}: {
  label: string;
  options: { value: AgentValue; name: string }[];
}) {
  if (options.length === 0) return null;
  return (
    <optgroup label={label}>
      {options.map(({ value, name }) => (
        <option key={value} value={value}>
          {name}
        </option>
      ))}
    </optgroup>
  );
}
