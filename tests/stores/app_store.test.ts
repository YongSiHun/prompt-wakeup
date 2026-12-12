import { beforeEach, expect, it, vi } from "vitest";
import { deferred } from "../support/deferred";
import { makeCli, makeExecution, makeSnapshot } from "../support/fixtures";
import type { Snapshot } from "../../src/types";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

beforeEach(() => {
  vi.resetModules();
  invoke.mockReset();
});

it("동시에 요청한 탐지는 하나의 작업을 공유한다", async () => {
  const pending = deferred<unknown[]>();
  invoke.mockReturnValue(pending.promise);
  const { useAppStore } = await import("../../src/stores/app_store");
  const first = useAppStore.getState().detect();
  const second = useAppStore.getState().detect();
  expect(first).toBe(second);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(useAppStore.getState().detecting).toBe(true);
  pending.resolve([]);
  await first;
  expect(useAppStore.getState().detecting).toBe(false);
});

it("변경 요청이 실패해도 화면을 갱신하고 원래 오류를 전달한다", async () => {
  const { useAppStore } = await import("../../src/stores/app_store");
  const refresh = vi.fn().mockResolvedValue(undefined);
  useAppStore.setState({ refresh });
  invoke.mockRejectedValueOnce(new Error("저장 실패"));
  await expect(
    useAppStore.getState().saveSettings(makeSnapshot().settings),
  ).rejects.toThrow("저장 실패");
  expect(refresh).toHaveBeenCalledOnce();
});

it("진행 중에 들어온 조회 요청을 한 번의 최신 조회로 합친다", async () => {
  const first = deferred<Snapshot>();
  const newest = makeSnapshot({ warnings: ["최신 상태"] });
  invoke.mockReturnValueOnce(first.promise).mockResolvedValueOnce(newest);
  const { useAppStore } = await import("../../src/stores/app_store");
  const store = useAppStore.getState();
  const request = store.refresh();
  expect(store.refresh()).toBe(request);
  expect(store.refresh()).toBe(request);
  expect(invoke).toHaveBeenCalledTimes(1);
  first.resolve(makeSnapshot());
  await request;
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(useAppStore.getState().data).toEqual(newest);
});

// 테스트 · 초기 이력 20건과 추가 조회 요청
it("이력 더 보기를 연속 클릭해도 다음 20건만 한 번 요청한다", async () => {
  const older = deferred<Snapshot>();
  const records = Array.from({ length: 20 }, (_, id) =>
    makeExecution({ id: String(id) }),
  );
  invoke
    .mockResolvedValueOnce(
      makeSnapshot({ has_more_executions: true, executions: records }),
    )
    .mockReturnValueOnce(older.promise);
  const { useAppStore } = await import("../../src/stores/app_store");
  const store = useAppStore.getState();
  await store.refresh();
  const request = store.loadOlderExecutions();
  void store.loadOlderExecutions();

  expect(invoke.mock.calls).toEqual([
    ["snapshot", { executionLimit: 20 }],
    ["snapshot", { executionLimit: 40 }],
  ]);
  const allRecords = [makeExecution({ id: "older" }), ...records];
  older.resolve(makeSnapshot({ executions: allRecords }));
  await request;
  expect(useAppStore.getState().data?.executions).toEqual(allRecords);
  expect(useAppStore.getState().loadingOlderExecutions).toBe(false);
});

// 테스트 · 카드가 사라져도 실행 실패 알림 보존
it("실패 뒤 예약 카드가 사라지면 작업 오류를 앱 알림에 남긴다", async () => {
  const { useAppStore } = await import("../../src/stores/app_store");
  invoke
    .mockRejectedValueOnce(new Error("CLI를 시작할 수 없습니다."))
    .mockResolvedValueOnce(makeSnapshot());
  await expect(
    useAppStore.getState().changeSchedule("job-1", "run"),
  ).rejects.toThrow("CLI를 시작할 수 없습니다.");
  expect(useAppStore.getState().error).toBe("CLI를 시작할 수 없습니다.");
});

it("내용이 바뀌지 않은 실행 이력은 기존 목록 참조를 유지한다", async () => {
  const original = makeSnapshot({ executions: [makeExecution()] });
  invoke
    .mockResolvedValueOnce(original)
    .mockResolvedValueOnce(structuredClone(original));
  const { useAppStore } = await import("../../src/stores/app_store");
  await useAppStore.getState().refresh();
  await useAppStore.getState().refresh();
  expect(useAppStore.getState().data?.executions).toBe(original.executions);
});

it("탐지 실패 후 탐색을 다시 실행할 수 있다", async () => {
  invoke
    .mockRejectedValueOnce(new Error("탐지 실패"))
    .mockResolvedValueOnce([]);
  const { useAppStore } = await import("../../src/stores/app_store");
  await useAppStore.getState().detect();
  expect(useAppStore.getState().detecting).toBe(false);
  expect(useAppStore.getState().detectionError).toBe("탐지 실패");
  await useAppStore.getState().detect();
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("늦게 도착한 탐지가 수동 선택 경로를 덮어쓰지 않는다", async () => {
  const pending = deferred<unknown[]>();
  const cli = makeCli({ executable_path: "C:/custom/codex.exe" });
  invoke.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(cli);
  const { useAppStore } = await import("../../src/stores/app_store");
  const store = useAppStore.getState();
  const detection = store.detect();
  await store.registerCli(cli.kind, cli.executable_path);
  pending.resolve([makeCli()]);
  await detection;
  expect(useAppStore.getState().clis).toEqual([cli]);
});
