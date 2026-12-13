import type { AgentValue, CliInfo } from "../../types";
import { availableClis, cliLabels } from "./cli_service";

export function AgentSelect({
  clis,
  value,
  onChange,
  required,
  emptyLabel = "AI 에이전트 선택",
}: {
  clis: CliInfo[];
  value: AgentValue;
  onChange: (value: AgentValue) => void;
  required?: boolean;
  emptyLabel?: string;
}) {
  const options = availableClis(clis);
  return (
    <select
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value as AgentValue)}
    >
      <option value="">{emptyLabel}</option>
      {value && !options.some(({ kind }) => kind === value) && (
        <option value={value}>{cliLabels[value]} · 저장된 선택</option>
      )}
      {options.map(({ kind }) => (
        <option key={kind} value={kind}>
          {cliLabels[kind]}
        </option>
      ))}
    </select>
  );
}
