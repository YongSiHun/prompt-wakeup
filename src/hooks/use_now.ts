import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

// 시계 · 기준 시각 갱신과 구독 통지
function tick() {
  now = Date.now();
  listeners.forEach((listener) => listener());
}

// 시계 · 현재 창 가시성에 맞춰 공용 타이머 조정
function updateTimer() {
  clearInterval(timer);
  timer = undefined;
  if (document.hidden) return;
  timer = setInterval(tick, 1000);
  tick();
}

// 시계 · 첫 구독부터 마지막 구독 해제까지 관리
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", updateTimer);
    updateTimer();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", updateTimer);
      clearInterval(timer);
      timer = undefined;
    }
  };
}

// 시계 · 카운트다운에 표시되는 값만 구독
export function useNow<T>(select: (time: number) => T) {
  return useSyncExternalStore(subscribe, () => select(now));
}
