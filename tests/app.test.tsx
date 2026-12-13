import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { version } from "../package.json";
import App from "../src/App";
import { resetAppStore } from "./support/app_store";
vi.mock("../src/hooks/use_backend", () => ({ useBackend: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
const skipGuideKey = "prompt-wakeup.skip-startup-guide";

beforeEach(() => {
  localStorage.setItem(skipGuideKey, version);
  resetAppStore();
});
it("예약·실행 기록·설정·가이드 화면을 전환한다", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "예약 작업" })).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "예약 작업" })
      .getAttribute("aria-current"),
  ).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "실행 기록" }));
  expect(
    screen.getByRole("heading", { name: "실행 기록이 없습니다" }),
  ).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "실행 기록" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "설정" }));
  expect(
    screen.queryByRole("heading", { name: "데스크톱 에이전트" }),
  ).toBeNull();
  expect(screen.getByRole("heading", { name: "CLI 에이전트" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "알림 및 권한" })).toBeNull();
  expect(screen.queryByLabelText("시스템 알림 사용")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "사용 가이드" }));
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "사용 가이드" }),
  );
});
it("시작 가이드를 차례대로 보고 자동 표시를 끌 수 있다", () => {
  localStorage.removeItem(skipGuideKey);
  const app = render(<App />);
  const guide = within(screen.getByRole("dialog", { name: "처음 사용하기" }));
  expect(guide.getByRole("heading", { name: "에이전트 연결" })).toBeTruthy();
  fireEvent.click(guide.getByRole("button", { name: "다음" }));
  expect(guide.getByRole("heading", { name: "작업 예약" })).toBeTruthy();
  fireEvent.click(guide.getByRole("button", { name: "다음" }));
  expect(guide.getByRole("heading", { name: "결과 확인" })).toBeTruthy();
  fireEvent.click(guide.getByRole("button", { name: "다시 보지 않음" }));
  expect(screen.queryByRole("dialog", { name: "처음 사용하기" })).toBeNull();
  expect(localStorage.getItem(skipGuideKey)).toBe(version);
  app.unmount();

  render(<App />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "사용 가이드" }));
  fireEvent.click(screen.getByRole("button", { name: "단계별 가이드" }));
  expect(screen.getByRole("dialog", { name: "처음 사용하기" })).toBeTruthy();
});

it.each(["1", "0.0.0"])(
  "이전 버전에서 가이드를 숨겼어도 업데이트 후 다시 표시한다 (%s)",
  (previous) => {
    localStorage.setItem(skipGuideKey, previous);
    render(<App />);
    expect(screen.getByRole("dialog", { name: "처음 사용하기" })).toBeTruthy();
  },
);
