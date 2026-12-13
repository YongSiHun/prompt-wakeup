import type {
  CliInfo,
  ExecutionRecord,
  OutputPreview,
  Schedule,
  Settings,
  Snapshot,
} from "../../src/types";
// Test: make settings.
export function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    default_cli: "codex",
    default_desktop_app: null,
    default_directory: "C:/작업 폴더",
    theme: "light",
    retention_days: 90,
    ...overrides,
  };
}
// Test: make cli.
export function makeCli(overrides: Partial<CliInfo> = {}): CliInfo {
  return {
    kind: "codex",
    executable_path: "C:/tools/codex.exe",
    available: true,
    managed_install: false,
    version: "1.0",
    validation_error: null,
    ...overrides,
  };
}
// Test: make schedule.
type CliSchedule = Extract<Schedule, { cli: string }>;
export function makeSchedule(
  overrides: Partial<CliSchedule> = {},
): CliSchedule {
  return {
    id: "job-1",
    name: "예약 테스트",
    cli: "codex",
    cli_path: "C:/tools/codex.exe",
    working_directory: "C:/작업",
    prompt: "작업",
    scheduled_at: "2037-01-01T00:00:00Z",
    timezone: "Asia/Seoul",
    local_time: "2037-01-01T09:00:00",
    status: "pending",
    ...overrides,
  };
}
// Test: make execution.
export function makeExecution(
  overrides: Partial<ExecutionRecord> = {},
): ExecutionRecord {
  return {
    id: "run-1",
    name: "첫 작업",
    cli: "codex",
    started_at: "2026-01-01T00:00:00Z",
    ended_at: null,
    status: "launched",
    exit_code: null,
    error: null,
    ...overrides,
  };
}
// 테스트 · CLI 출력 미리보기 자료
export function makeOutput(
  text: string | null,
  overrides: Partial<OutputPreview> = {},
): OutputPreview {
  return {
    revision: "rev-1",
    path: "C:/runs/run-1.output",
    truncated: false,
    text,
    ...overrides,
  };
}

// 테스트 · 앱 요약 응답 자료
export function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    has_more_executions: false,
    warnings: [],
    settings: makeSettings(),
    schedules: [],
    executions: [],
    desktop_apps: [],
    ...overrides,
  };
}
