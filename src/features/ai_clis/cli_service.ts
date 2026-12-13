import {
  isCliKind,
  type AgentId,
  type AgentGroup,
  type CliInfo,
  type CliKind,
  type TargetLabel,
} from "../../types";

export const cliLabels: Record<CliKind, string> = {
  codex: "Codex CLI",
  claude: "Claude Code",
  gemini: "Gemini CLI",
};

export function cliName(kind: AgentId, name?: string) {
  return isCliKind(kind) ? cliLabels[kind] : (name ?? "직접 연결한 CLI");
}

export function agentName(target: TargetLabel) {
  return "desktop_name" in target
    ? target.desktop_name
    : labelWithNickname(cliName(target.cli, target.cli_name), target.nickname);
}

function labelWithNickname(name: string, nickname?: string) {
  return nickname ? `${nickname} (${name})` : name;
}

export function agentGroupName(group: AgentGroup) {
  return [group, ...(group.participants ?? [])].map(agentName).join(" · ");
}

// CLI · 사용 가능한 연결 목록
export function availableClis(clis: CliInfo[]) {
  return clis.filter(
    (cli) => cli.available && cli.executable_path.trim() !== "",
  );
}
