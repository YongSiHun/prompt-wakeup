export const cliKinds = ["codex", "claude", "gemini"] as const;
export type CliKind = (typeof cliKinds)[number];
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
  version: string | null;
  validation_error: string | null;
}
export interface ScheduleInput {
  name: string;
  cli: CliKind;
  cli_path: string;
  working_directory: string;
  prompt: string;
  scheduled_at: string;
  timezone: string;
  local_time: string;
}
export interface Schedule extends ScheduleInput {
  id: string;
  status: Status;
}
export type ScheduleSummary = Pick<
  Schedule,
  "id" | "name" | "cli" | "working_directory" | "scheduled_at" | "status"
>;
export interface ExecutionRecord {
  id: string;
  name: string;
  cli: CliKind;
  started_at: string;
  ended_at: string | null;
  status:
    | Exclude<Status, "pending" | "canceled" | "missed">
    | "unknown"
    | "tracking_unavailable";
  exit_code: number | null;
  error: string | null;
}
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
  default_directory: string;
  theme: "system" | "light" | "dark";
  retention_days: number;
}
export interface Snapshot {
  schedules: ScheduleSummary[];
  executions: ExecutionRecord[];
  settings: Settings;
  has_more_executions: boolean;
  warnings: string[];
}
