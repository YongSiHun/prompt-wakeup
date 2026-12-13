import type { AgentValue, CliInfo } from "../../types";
import { availableClis, cliName } from "./cli_service";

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
        <option value={value}>
          {cliName(value, clis.find((cli) => cli.kind === value)?.custom?.name)}{" "}
          · 저장된 선택
        </option>
      )}
      {options.map(({ kind, custom }) => (
        <option key={kind} value={kind}>
          {cliName(kind, custom?.name)}
        </option>
      ))}
    </select>
  );
}
