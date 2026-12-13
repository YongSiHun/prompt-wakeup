export const cliKinds = ["codex", "claude", "gemini"] as const;
export type CliKind = (typeof cliKinds)[number];

export type SetupPage =
  | `${CliKind}_cli`
  | `${CliKind}_desktop`
  | "gemini_auth"
  | "node_js";

export interface CliPreflight {
  auth:
    | "signed_in"
    | "login_required"
    | "login_expiring"
    | "credentials_configured"
    | "unverified";
  directory_issue: string | null;
}
export type Status =
  | "pending"
  | "launching"
  | "launched"
  | "completed"
  | "failed"
  | "canceled"
  | "missed";
export interface CliInfo {
  kind: CliKind;
  executable_path: string;
  available: boolean;
  managed_install: boolean;
  version: string | null;
  validation_error: string | null;
}
export interface InstalledApp {
  name: string;
  path: string;
}
export interface DesktopApp extends InstalledApp {
  window_title: string;
  prepare_shortcut: string;
  send_shortcut: string;
}
export interface DesktopConnection extends DesktopApp {
  id: string;
}
export type AgentValue = CliKind | `app:${string}` | "";
export type CliTarget = {
  cli: CliKind;
  cli_path: string;
  working_directory: string;
};
export type ScheduleTarget = CliTarget | { desktop: DesktopConnection };
export type TargetLabel = { cli: CliKind } | { desktop_name: string };

interface ScheduleFields {
  name: string;
  prompt: string;
  scheduled_at: string;
  timezone: string;
  local_time: string;
}
export type ScheduleInput = ScheduleFields & ScheduleTarget;
export type Schedule = ScheduleInput & { id: string; status: Status };
export type ScheduleSummary = Pick<
  Schedule,
  "id" | "name" | "scheduled_at" | "status"
> &
  ({ cli: CliKind; working_directory: string } | { desktop_name: string });

export type ExecutionRecord = TargetLabel & {
  id: string;
  name: string;
  started_at: string;
  ended_at: string | null;
  status:
    | Exclude<Status, "pending" | "canceled" | "missed">
    | "unknown"
    | "tracking_unavailable"
    | "input_sent";
  exit_code: number | null;
  error: string | null;
};
export type ExecutionPrompt =
  | { source: "recorded" | "schedule"; text: string }
  | { source: "unavailable" };

export interface OutputPreview {
  revision: string | null;
  path: string | null;
  text: string | null;
  truncated: boolean;
}

export interface Settings {
  default_cli: CliKind | null;
  default_desktop_app: string | null;
  default_directory: string;
  theme: "system" | "light" | "dark";
  retention_days: number;
}
export interface Snapshot {
  schedules: ScheduleSummary[];
  executions: ExecutionRecord[];
  settings: Settings;
  desktop_apps: DesktopConnection[];
  has_more_executions: boolean;
  warnings: string[];
}
