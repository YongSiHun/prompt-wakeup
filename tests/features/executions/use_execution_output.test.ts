import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { useExecutionOutput } from "../../../src/features/executions/use_execution_output";
import type { OutputPreview } from "../../../src/types";
import { deferred } from "../../support/deferred";
import { makeExecution, makeOutput } from "../../support/fixtures";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());

it("이전 리비전을 전달하고 종료 시 최신 출력을 전체 조회한다", async () => {
  vi.useFakeTimers();
  vi.mocked(invoke)
    .mockResolvedValueOnce(makeOutput("진행 중"))
    .mockResolvedValueOnce(makeOutput(null))
    .mockResolvedValue(makeOutput("최종 결과", { revision: "rev-2" }));
  const { result, rerender } = renderHook(useExecutionOutput, {
    initialProps: makeExecution(),
  });
  await act(async () => {
    await Promise.resolve();
  });
  expect(result.current.output).toBe("진행 중");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(result.current.output).toBe("진행 중");
  expect(invoke).toHaveBeenLastCalledWith("execution_output", {
    id: "run-1",
    knownRevision: "rev-1",
  });
  rerender(
    makeExecution({ status: "completed", ended_at: "2026-01-01T00:01:00Z" }),
  );
  await act(async () => {
    await Promise.resolve();
  });
  expect(result.current.output).toBe("최종 결과");
  expect(invoke).toHaveBeenLastCalledWith("execution_output", {
    id: "run-1",
    knownRevision: null,
  });
  expect(vi.getTimerCount()).toBe(0);
});

it("완료된 기록은 상세에 다시 들어가면 최신 미리보기를 읽는다", async () => {
  const text = "한글 결과\n".repeat(20000);
  vi.mocked(invoke).mockResolvedValue(makeOutput(text, { truncated: true }));
  const record = makeExecution({
    status: "completed",
    ended_at: "2026-01-01T00:01:00Z",
  });
  const first = renderHook(() => useExecutionOutput(record));
  await waitFor(() => expect(first.result.current.output).toBe(text));
  expect(first.result.current.truncated).toBe(true);
  first.unmount();
  const second = renderHook(() => useExecutionOutput(record));
  await waitFor(() => expect(second.result.current.output).toBe(text));
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("출력 조회가 실패해도 다시 시도할 수 있다", async () => {
  vi.mocked(invoke)
    .mockRejectedValueOnce("읽기 실패")
    .mockResolvedValueOnce(makeOutput("읽은 출력"));
  const { result } = renderHook(() =>
    useExecutionOutput(makeExecution({ ended_at: "2026-01-01T00:01:00Z" })),
  );
  await waitFor(() => expect(result.current.error).toBe("읽기 실패"));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.output).toBe("읽은 출력"));
  expect(result.current.error).toBeNull();
});

it("화면을 떠나면 출력 조회 타이머를 정리한다", async () => {
  vi.useFakeTimers();
  vi.mocked(invoke).mockResolvedValue(makeOutput("진행 중"));
  const { unmount } = renderHook(() => useExecutionOutput(makeExecution()));
  await act(async () => {
    await Promise.resolve();
  });
  expect(vi.getTimerCount()).toBe(1);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("다른 기록으로 전환하면 늦은 이전 출력을 무시한다", async () => {
  const oldRequest = deferred<OutputPreview>();
  const newRequest = deferred<OutputPreview>();
  vi.mocked(invoke)
    .mockReturnValueOnce(oldRequest.promise)
    .mockReturnValueOnce(newRequest.promise);
  const { result, rerender } = renderHook(useExecutionOutput, {
    initialProps: makeExecution(),
  });
  rerender(makeExecution({ id: "run-2" }));
  expect(result.current.output).toBe("");
  await act(async () => {
    newRequest.resolve(makeOutput("새 작업 결과"));
  });
  expect(result.current.output).toBe("새 작업 결과");
  await act(async () => {
    oldRequest.resolve(makeOutput("이전 작업 결과"));
  });
  expect(result.current.output).toBe("새 작업 결과");
});

it("종료 시 마지막 조회에 실패해도 받은 출력을 보존한다", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(makeOutput("진행 로그"))
    .mockRejectedValueOnce("읽기 실패");
  const { result, rerender } = renderHook(useExecutionOutput, {
    initialProps: makeExecution(),
  });
  await waitFor(() => expect(result.current.output).toBe("진행 로그"));
  rerender(
    makeExecution({ status: "completed", ended_at: "2026-01-01T00:01:00Z" }),
  );
  await waitFor(() => expect(result.current.error).toBe("읽기 실패"));
  expect(result.current.output).toBe("진행 로그");
});
