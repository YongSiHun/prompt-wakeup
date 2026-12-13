export const cliKinds = ["codex", "claude", "gemini"] as const;
export type CliKind = (typeof cliKinds)[number];
export type CustomCliId = `${string}-${string}-${string}-${string}-${string}`;
export type AgentId = CliKind | CustomCliId;

export function isCliKind(value: string): value is CliKind {
  return cliKinds.some((kind) => kind === value);
}

export type SetupPage = `${CliKind}_cli` | "gemini_auth" | "node_js";

export interface CliPreflight {
  auth:
    | "signed_in"
    | "login_required"
    | "login_expiring"
    | "credentials_configured"
    | "gemini_api_key_selected"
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
export interface CustomCli {
  name: string;
  executable_path: string;
  arguments: string[];
}

export interface AgentIntegrations {
  skill_files: string[];
  mcp_files: string[];
}

export interface CliInfo {
  kind: AgentId;
  custom?: Pick<CustomCli, "name" | "arguments">;
  executable_path: string;
  available: boolean;
  managed_install: boolean;
  version: string | null;
  validation_error: string | null;
}
export type AgentValue = AgentId | "";
export const MAX_SCHEDULE_AGENTS = 30;

export type AgentRole = "orchestrator" | "worker";

export type ScheduleAgent = {
  cli: AgentId;
  cli_path: string;
  role?: AgentRole;
  nickname?: string;
};
// 실행 기록과 취소된 예약은 업데이트 이전의 에이전트 이름도 표시합니다.
export type TargetLabel =
  | { cli: AgentId; cli_name?: string; nickname?: string }
  | { desktop_name: string };

export type AgentGroup = TargetLabel & { participants?: TargetLabel[] };

interface ScheduleFields {
  name: string;
  prompt: string;
  working_directory: string;
  additional_directories?: string[];
  approve_edits?: boolean;
  trust_gemini_workspace?: boolean;
  participants?: ScheduleAgent[];
  scheduled_at: string;
  timezone: string;
  local_time: string;
}
export type ScheduleInput = ScheduleFields & ScheduleAgent;
export type Schedule = ScheduleInput & { id: string; status: Status };
export type ScheduleSummary = Pick<
  Schedule,
  "id" | "name" | "scheduled_at" | "status"
> &
  AgentGroup & { working_directory?: string };

export type ExecutionRecord = AgentGroup & {
  id: string;
  name: string;
  started_at: string;
  ended_at: string | null;
  status:
    | Exclude<Status, "pending" | "missed">
    | "unknown"
    | "tracking_unavailable"
    | "input_sent";
  exit_code: number | null;
  error: string | null;
  can_retry: boolean;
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
  default_cli: AgentId | null;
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
