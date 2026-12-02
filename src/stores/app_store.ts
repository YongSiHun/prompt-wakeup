import { create } from "zustand";
import { desktop, type Mutation } from "../data/desktop";
import type { Snapshot, CliInfo } from "../types";
interface Store {
  data: Snapshot | null;
  loadError: string | null;
  clis: CliInfo[];
  error: string | null;
  busy: boolean;
  refresh: () => Promise<void>;
  detect: () => Promise<void>;
  perform: typeof perform;
  setError: (error: string | null) => void;
  addCli: (cli: CliInfo) => void;
}
let pendingOperations = 0;
let snapshotRequest = 0;
let detectionRequest: Promise<void> | null = null;
// 상태: 진행 중 작업 집계.
async function busy<T>(operation: () => Promise<T>): Promise<T> {
  pendingOperations++;
  if (pendingOperations === 1) useAppStore.setState({ busy: true });
  try {
    return await operation();
  } finally {
    pendingOperations--;
    if (pendingOperations === 0) useAppStore.setState({ busy: false });
  }
}
// IPC: 최신 조회 반영.
async function refresh() {
  const request = ++snapshotRequest;
  if (useAppStore.getState().loadError)
    useAppStore.setState({ loadError: null });
  try {
    const data = await desktop.snapshot();
    if (request === snapshotRequest)
      useAppStore.setState({ data, loadError: null });
  } catch (error) {
    if (request === snapshotRequest) reportSnapshotError(error);
  }
}
// 초기 조회에 실패하면 다시 불러오기를 제공하고, 이후에는 기존 화면을 유지한다.
function reportSnapshotError(error: unknown) {
  if (useAppStore.getState().data) reportError(error);
  else useAppStore.setState({ loadError: String(error) });
}

function reportError(error: unknown) {
  useAppStore.setState({ error: String(error) });
}
// 자동 탐색을 기다리는 동안 직접 등록한 경로를 우선한다.
function mergeDetected(
  detected: CliInfo[],
  previous: CliInfo[],
  current: CliInfo[],
): CliInfo[] {
  const before = new Map(previous.map((item) => [item.kind, item]));
  const selected = current.filter((item) => before.get(item.kind) !== item);
  return [
    ...new Map(
      [...detected, ...selected].map((item) => [item.kind, item]),
    ).values(),
  ];
}
// IPC: CLI 탐지.
async function discover() {
  const previous = useAppStore.getState().clis;
  try {
    const clis = await desktop.detectClis();
    useAppStore.setState((current) => ({
      clis: mergeDetected(clis, previous, current.clis),
    }));
  } catch (error) {
    reportError(error);
  }
}
// IPC: 중복 탐지 병합.
function detect() {
  detectionRequest ??= busy(discover).finally(() => {
    detectionRequest = null;
  });
  return detectionRequest;
}
// IPC: 명령 실행·상태 갱신.
async function perform(...mutation: Mutation): Promise<boolean> {
  return busy(async () => {
    useAppStore.setState({ error: null });
    try {
      await desktop.mutate(...mutation);
      await useAppStore.getState().refresh();
      return true;
    } catch (error) {
      reportError(error);
      return false;
    }
  });
}
export const useAppStore = create<Store>((set) => ({
  data: null,
  loadError: null,
  clis: [],
  error: null,
  busy: false,
  refresh,
  detect,
  perform,
  // 상태: 공통 오류 갱신.
  setError: (error) => set({ error }),
  // CLI: 같은 종류의 경로 교체.
  addCli: (cli) =>
    set((state) => ({
      clis: [...state.clis.filter((item) => item.kind !== cli.kind), cli],
    })),
}));
