import type { CliInfo, CliKind, TargetLabel } from "../../types";

export const cliLabels: Record<CliKind, string> = {
  codex: "Codex CLI",
  claude: "Claude Code",
  gemini: "Gemini CLI",
};

export function agentName(target: TargetLabel) {
  return "desktop_name" in target ? target.desktop_name : cliLabels[target.cli];
}

// CLI · 사용 가능한 연결 목록
export function availableClis(clis: CliInfo[]) {
  return clis.filter(
    (cli) => cli.available && cli.executable_path.trim() !== "",
  );
}
