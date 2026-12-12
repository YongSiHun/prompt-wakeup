import type { CliInfo, CliKind } from "../../types";
import { availableClis, cliLabels } from "./cli_service";

// UI · 사용 가능한 CLI와 저장된 선택
export function CliSelect({
  clis,
  value,
  allowSaved = false,
  onChange,
  required,
  emptyLabel = "AI CLI 선택",
}: {
  clis: CliInfo[];
  value: CliKind | "";
  allowSaved?: boolean;
  onChange: (kind: CliKind | "") => void;
  required?: boolean;
  emptyLabel?: string;
}) {
  const choices = availableClis(clis);
  const savedChoice =
    value && allowSaved && !choices.some((cli) => cli.kind === value)
      ? value
      : "";
  return (
    <select
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value as CliKind | "")}
    >
      <option value="">{emptyLabel}</option>
      {savedChoice && (
        <option value={savedChoice}>
          {cliLabels[savedChoice]} · 저장된 선택
        </option>
      )}
      {choices.map(({ kind }) => (
        <option key={kind} value={kind}>
          {cliLabels[kind]}
        </option>
      ))}
    </select>
  );
}
