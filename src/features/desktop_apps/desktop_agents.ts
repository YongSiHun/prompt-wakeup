import { useMemo } from "react";
import { useAppStore } from "../../stores/app_store";
import {
  cliKinds,
  type AgentValue,
  type CliKind,
  type DesktopApp,
  type DesktopConnection,
  type InstalledApp,
  type Settings,
} from "../../types";

const knownAgents =
  /\b(codex|chatgpt|claude|gemini|cursor|windsurf|copilot|perplexity|lm studio|ollama)\b/i;

export const desktopProviders = {
  codex: { label: "ChatGPT · Codex", installed: /^(ChatGPT|Codex)\b/i },
  claude: { label: "Claude Desktop", installed: /^Claude\b/i },
  gemini: { label: "Gemini", installed: /^Gemini\b/i },
} satisfies Record<CliKind, { label: string; installed: RegExp }>;

export function desktopProvider(name: string) {
  return cliKinds.find((kind) => desktopProviders[kind].installed.test(name));
}

export const installedPrefix = "installed:";
export const desktopValue = (id: string) => `app:${id}` as const;
export function isDesktopValue(value: AgentValue): value is `app:${string}` {
  return value.startsWith("app:");
}

export function defaultAgent(settings: Settings): AgentValue {
  return settings.default_desktop_app
    ? desktopValue(settings.default_desktop_app)
    : (settings.default_cli ?? "");
}

export function isKnownAgent(app: InstalledApp) {
  return knownAgents.test(app.name);
}

export function desktopDefaults(app: InstalledApp): DesktopApp {
  return {
    ...app,
    window_title: "",
    prepare_shortcut: /\bcodex\b/i.test(app.name) ? "CmdOrCtrl+N" : "",
    send_shortcut: "Enter",
  };
}

function desktopAgents(
  saved: DesktopConnection[],
  installed: InstalledApp[] | null,
): DesktopConnection[] {
  const paths = new Set(saved.map((app) => app.path));
  const found = (installed ?? [])
    .filter((app) => isKnownAgent(app) && !paths.has(app.path))
    .map((app) => ({
      ...desktopDefaults(app),
      id: installedPrefix + app.path,
    }));
  return [...saved, ...found].sort((a, b) =>
    a.name.localeCompare(b.name, "ko"),
  );
}

export function useDesktopAgents() {
  const saved = useAppStore((state) => state.data!.desktop_apps);
  const installed = useAppStore((state) => state.installedApps);
  return useMemo(() => desktopAgents(saved, installed), [saved, installed]);
}

export const isMac = /Mac/i.test(navigator.userAgent);
