import { desktop } from "../data/desktop";
import type {
  CliInfo,
  CliKind,
  CliPreflight,
  DesktopApp,
  DesktopConnection,
  InstalledApp,
  ExecutionPrompt,
  OutputPreview,
  Schedule,
  ScheduleInput,
  Settings,
  Snapshot,
  SetupPage,
} from "../types";

// IPC · 데스크톱 앱 이벤트 연결
export function subscribeToApp(callbacks: {
  refresh: () => void;
  reportError: (cause: string) => void;
  navigate: (page: string) => void;
  requestClose: () => void;
}) {
  return [
    desktop.subscribe("state-changed", callbacks.refresh),
    desktop.subscribe<string>("backend-error", ({ payload }) =>
      callbacks.reportError(payload),
    ),
    desktop.subscribe<string>("navigate", ({ payload }) =>
      callbacks.navigate(payload),
    ),
    desktop.subscribe("close-requested", callbacks.requestClose),
  ];
}

export const tasks = {
  // 조회 · 예약과 지정 범위 이력 요약
  snapshot: (executionLimit: number) =>
    desktop.request<Snapshot>("snapshot", { executionLimit }),
  // 조회 · 예약 상세 정보
  schedule: (id: string) =>
    desktop.request<Schedule>("schedule_details", { id }),
  // IPC · 예약 등록 또는 수정
  saveSchedule: (id: string | null, input: ScheduleInput) =>
    desktop.request<void>("save_schedule", { id, input }),
  // IPC · 예약 취소 또는 즉시 실행
  changeSchedule: (id: string, action: "run" | "cancel") =>
    desktop.request<void>("schedule_action", { id, action }),
  // 조회 · 실행 이력의 프롬프트
  executionPrompt: (id: string) =>
    desktop.request<ExecutionPrompt>("execution_prompt", { id }),
  // 조회 · 변경된 출력 미리보기
  executionOutput: (id: string, knownRevision: string | null) =>
    desktop.request<OutputPreview>("execution_output", { id, knownRevision }),
  // OS · 출력 파일 또는 폴더 열기
  openExecutionOutput: (id: string, folder: boolean) =>
    desktop.request<void>("open_execution_output", { id, folder }),
  // IPC · 종료된 실행 이력 삭제
  deleteExecution: (id: string) =>
    desktop.request<void>("delete_execution", { id }),
  // IPC · 사용자 환경 설정 저장
  saveSettings: (settings: Settings) =>
    desktop.request<void>("save_settings", { settings }),
  // CLI · 설치된 실행 파일 찾기
  detectClis: () => desktop.request<CliInfo[]>("detect_clis"),
  // CLI · 직접 지정한 실행 파일 연결
  registerCli: (kind: CliKind, path: string) =>
    desktop.request<CliInfo>("manual_cli", { kind, path: path.trim() }),
  installCli: (kind: CliKind, makeDefault: boolean) =>
    desktop.request<CliInfo>("install_cli", { kind, makeDefault }),
  uninstallCli: (kind: CliKind) =>
    desktop.request<CliInfo>("uninstall_cli", { kind }),
  openCliLogin: (kind: CliKind, path: string) =>
    desktop.request<void>("open_cli_login", { kind, path }),
  checkCliSetup: (kind: CliKind, path: string, directory?: string) =>
    desktop.request<CliPreflight>("check_cli_setup", {
      kind,
      path,
      directory: directory ?? null,
    }),
  openSetupPage: (page: SetupPage) =>
    desktop.request<void>("open_setup_page", { page }),
  checkDesktopSetup: (path: string, windowTitle: string) =>
    desktop.request<void>("check_desktop_setup", { path, windowTitle }),
  installedApps: () =>
    desktop.request<InstalledApp[]>("installed_desktop_apps"),
  openDesktopApp: (path: string) =>
    desktop.request<void>("open_desktop_app", { path }),
  saveDesktopApp: (id: string | null, app: DesktopApp) =>
    desktop.request<DesktopConnection>("save_desktop_app", { id, app }),
  removeDesktopApp: (id: string) =>
    desktop.request<void>("remove_desktop_app", { id }),
  // IPC · 트레이로 보내기 또는 종료
  closeApp: (action: "tray" | "quit") =>
    desktop.request<void>("close_app", { action }),
  chooseDirectory: desktop.chooseDirectory,
  chooseExecutable: desktop.chooseExecutable,
};
