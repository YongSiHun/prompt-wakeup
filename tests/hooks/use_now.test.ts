import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useNow } from "../../src/hooks/use_now";
it("여러 카운트다운이 하나의 타이머를 공유하고 마지막 구독 해제 시 정리한다", () => {
  vi.useFakeTimers();
  const first = renderHook(() => useNow((now) => now));
  const second = renderHook(() => useNow((now) => now));
  expect(vi.getTimerCount()).toBe(1);
  first.unmount();
  expect(vi.getTimerCount()).toBe(1);
  second.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

// 테스트 · 숨겨진 창에서 타이머를 멈추고 복원 시각으로 갱신
it("창이 숨겨져 있으면 시계를 멈추고 돌아올 때 즉시 갱신한다", () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  const clock = renderHook(() => useNow((time) => time));
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(8000);
  visibility.mockReturnValue(false);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(vi.getTimerCount()).toBe(1);
  expect(clock.result.current).toBe(Date.now());
  clock.unmount();
  visibility.mockRestore();
});
