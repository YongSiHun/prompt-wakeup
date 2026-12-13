import { create } from "zustand";
import { shallow } from "zustand/shallow";
import { errorMessage } from "../lib/errors";
import { tasks } from "../services/tasks";
import type {
  CliInfo,
  CliKind,
  DesktopApp,
  DesktopConnection,
  InstalledApp,
  ScheduleInput,
  Settings,
  Snapshot,
} from "../types";

const EXECUTIONS_PER_PAGE = 20;

interface Store {
  data: Snapshot | null;
  loadError: string | null;
  executionLimit: number;
  loadingOlderExecutions: boolean;
  clis: CliInfo[];
  detecting: boolean;
  detectionError: string | null;
  installedApps: InstalledApp[] | null;
  scanningApps: boolean;
  appScanError: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  initialize: () => void;
  detect: () => Promise<void>;
  scanApps: () => Promise<void>;
  saveDesktopApp: (
    id: string | null,
    app: DesktopApp,
  ) => Promise<DesktopConnection>;
  removeDesktopApp: (id: string) => Promise<void>;
  loadOlderExecutions: () => Promise<void>;
  saveSchedule: (id: string | null, input: ScheduleInput) => Promise<void>;
  changeSchedule: (id: string, action: "run" | "cancel") => Promise<void>;
  deleteExecution: (id: string) => Promise<void>;
  saveSettings: (settings: Settings) => Promise<void>;
  setError: (error: string | null) => void;
  registerCli: (kind: CliKind, path: string) => Promise<CliInfo>;
  installCli: (kind: CliKind, makeDefault?: boolean) => Promise<CliInfo>;
  uninstallCli: (kind: CliKind) => Promise<void>;
}

let refreshRequest: Promise<void> | null = null;
let refreshQueued = false;
let detectionRequest: Promise<void> | null = null;
let appScanRequest: Promise<void> | null = null;

// 성능 · 변경 없는 목록 행의 참조 재사용
function reuseRows<T extends { id: string }>(previous: T[], next: T[]): T[] {
  const byId = new Map(previous.map((row) => [row.id, row]));
  const rows = next.map((row) => {
    const existing = byId.get(row.id);
    return existing && shallow(row, existing) ? existing : row;
  });
  return shallow(previous, rows) ? previous : rows;
}

// 성능 · 변경 없는 앱 상태의 참조 재사용
function reuseSnapshot(previous: Snapshot | null, next: Snapshot): Snapshot {
  if (!previous) return next;
  const snapshot = {
    ...next,
    settings: shallow(previous.settings, next.settings)
      ? previous.settings
      : next.settings,
    schedules: reuseRows(previous.schedules, next.schedules),
    executions: reuseRows(previous.executions, next.executions),
    desktop_apps: reuseRows(previous.desktop_apps, next.desktop_apps),
    warnings: shallow(previous.warnings, next.warnings)
      ? previous.warnings
      : next.warnings,
  };
  return shallow(previous, snapshot) ? previous : snapshot;
}

// 조회 · 앱 요약을 화면 상태에 반영
async function loadSnapshot() {
  try {
    const data = await tasks.snapshot(useAppStore.getState().executionLimit);
    useAppStore.setState((state) => ({
      data: reuseSnapshot(state.data, data),
      loadError: null,
    }));
  } catch (cause) {
    if (refreshQueued) return;
    const error = errorMessage(cause);
    useAppStore.setState((state) =>
      state.data ? { error } : { loadError: error },
    );
  }
}

// 조회 · 대기 중인 앱 갱신 처리
async function drainRefreshes() {
  do {
    refreshQueued = false;
    await loadSnapshot();
  } while (refreshQueued);
}

// 조회 · 진행 중에 도착한 갱신 요청 병합
function refresh() {
  if (refreshRequest) {
    refreshQueued = true;
    return refreshRequest;
  }
  if (useAppStore.getState().loadError)
    useAppStore.setState({ loadError: null });
  refreshRequest = drainRefreshes().finally(() => {
    refreshRequest = null;
  });
  return refreshRequest;
}

// 조회 · 실행 이력 표시 범위 확장
async function loadOlderExecutions() {
  const { data, executionLimit, loadingOlderExecutions, refresh } =
    useAppStore.getState();
  if (!data?.has_more_executions || loadingOlderExecutions) return;
  useAppStore.setState({
    executionLimit: Math.max(
      executionLimit,
      data.executions.length + EXECUTIONS_PER_PAGE,
    ),
    loadingOlderExecutions: true,
  });
  try {
    await refresh();
  } finally {
    useAppStore.setState({ loadingOlderExecutions: false });
  }
}

// 초기화 · 앱 요약과 CLI 목록 요청
function initialize() {
  const { data, clis, installedApps } = useAppStore.getState();
  if (!data && !refreshRequest) void refresh();
  if (clis.length === 0) void detect();
  if (installedApps === null) void scanApps();
}

// CLI · 검색 결과와 수동 연결 경로 병합
async function discover() {
  const previous = useAppStore.getState().clis;
  try {
    const detected = await tasks.detectClis();
    const before = new Map(previous.map((cli) => [cli.kind, cli]));
    useAppStore.setState(({ clis }) => {
      // A manually saved path takes priority over a scan that was already running.
      const registered = clis.filter((cli) => before.get(cli.kind) !== cli);
      const merged = new Map(
        [...detected, ...registered].map((cli) => [cli.kind, cli]),
      );
      return { clis: [...merged.values()] };
    });
  } catch (cause) {
    useAppStore.setState({ detectionError: errorMessage(cause) });
  }
}

// CLI · 진행 중인 설치 검색 공유
function detect() {
  if (detectionRequest) return detectionRequest;
  useAppStore.setState({ detecting: true, detectionError: null });
  detectionRequest = discover().finally(() => {
    detectionRequest = null;
    useAppStore.setState({ detecting: false });
  });
  return detectionRequest;
}

function scanApps(): Promise<void> {
  if (appScanRequest) return appScanRequest;
  useAppStore.setState({ scanningApps: true, appScanError: null });
  appScanRequest = tasks
    .installedApps()
    .then(
      (installedApps) => useAppStore.setState({ installedApps }),
      (cause: unknown) =>
        useAppStore.setState({ appScanError: errorMessage(cause) }),
    )
    .finally(() => {
      appScanRequest = null;
      useAppStore.setState({ scanningApps: false });
    });
  return appScanRequest;
}

async function saveDesktopApp(id: string | null, app: DesktopApp) {
  const connection = await tasks.saveDesktopApp(id, app);
  await useAppStore.getState().refresh();
  return connection;
}

// 상태 · 변경 요청 후 저장된 상태 재조회
async function perform(operation: () => Promise<void>) {
  try {
    await operation();
  } finally {
    await useAppStore.getState().refresh();
  }
}

// 작업 · 사라진 예약 카드의 동작 오류를 알림에 표시
async function changeSchedule(id: string, action: "run" | "cancel") {
  try {
    await perform(() => tasks.changeSchedule(id, action));
  } catch (cause) {
    const { data, setError } = useAppStore.getState();
    const pending = data?.schedules.some(
      (row) => row.id === id && row.status === "pending",
    );
    if (!pending) setError(errorMessage(cause));
    throw cause;
  }
}

// CLI · 검증된 연결 경로를 화면에 반영
function rememberCli(cli: CliInfo) {
  useAppStore.setState(({ clis }) => ({
    clis: [...clis.filter((item) => item.kind !== cli.kind), cli],
  }));
  return cli;
}

async function registerCli(kind: CliKind, path: string) {
  return rememberCli(await tasks.registerCli(kind, path));
}

async function installCli(kind: CliKind, makeDefault = false) {
  const cli = rememberCli(await tasks.installCli(kind, makeDefault));
  if (makeDefault) await refresh();
  return cli;
}

async function uninstallCli(kind: CliKind) {
  rememberCli(await tasks.uninstallCli(kind));
  await refresh();
}

export const useAppStore = create<Store>((set) => ({
  data: null,
  loadError: null,
  executionLimit: EXECUTIONS_PER_PAGE,
  loadingOlderExecutions: false,
  clis: [],
  detecting: false,
  detectionError: null,
  installedApps: null,
  scanningApps: false,
  appScanError: null,
  error: null,
  refresh,
  initialize,
  detect,
  scanApps,
  saveDesktopApp,
  removeDesktopApp: (id) => perform(() => tasks.removeDesktopApp(id)),
  loadOlderExecutions,
  // 작업 · 예약 저장과 목록 갱신
  saveSchedule: (id, input) => perform(() => tasks.saveSchedule(id, input)),
  changeSchedule,
  // 작업 · 실행 이력 삭제와 목록 갱신
  deleteExecution: (id) => perform(() => tasks.deleteExecution(id)),
  // 설정 · 환경 설정 저장과 화면 갱신
  saveSettings: (settings) => perform(() => tasks.saveSettings(settings)),
  registerCli,
  installCli,
  uninstallCli,
  // 오류 · 앱 공통 오류 갱신
  setError: (error) => set({ error }),
}));
