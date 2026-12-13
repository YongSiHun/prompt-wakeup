import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import App from "../src/App";
import { resetAppStore } from "./support/app_store";
vi.mock("../src/hooks/use_backend", () => ({ useBackend: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
beforeEach(() => resetAppStore());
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
    screen.getByRole("heading", { name: "데스크톱 에이전트" }),
  ).toBeTruthy();
  expect(screen.getByRole("heading", { name: "CLI 에이전트" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "알림 및 권한" })).toBeNull();
  expect(screen.queryByLabelText("시스템 알림 사용")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "사용 가이드" }));
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "사용 가이드" }),
  );
});
