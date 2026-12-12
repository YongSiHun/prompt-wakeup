import type { CliInfo, CliKind } from "../../types";

export const cliLabels: Record<CliKind, string> = {
  codex: "Codex",
  claude: "Claude Code",
  gemini: "Gemini CLI",
};

// CLI · 사용 가능한 연결 목록
export function availableClis(clis: CliInfo[]) {
  return clis.filter(
    (cli) => cli.available && cli.executable_path.trim() !== "",
  );
}
