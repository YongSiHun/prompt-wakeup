import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import App from "../src/App";
import { resetAppStore } from "./support/app_store";
vi.mock("../src/hooks/use_backend", () => ({ useBackend: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
beforeEach(() => resetAppStore());
it("예약·실행 결과·설정 화면을 전환한다", () => {
  render(<App />);
  expect(screen.getByRole("heading", { name: "예약 작업" })).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "예약 작업" })
      .getAttribute("aria-current"),
  ).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "실행 이력" }));
  expect(
    screen.getByRole("heading", { name: "실행 이력이 없습니다" }),
  ).toBeTruthy();
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "실행 이력" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "설정" }));
  expect(screen.getByRole("heading", { name: "AI CLI 연결" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "알림 및 권한" })).toBeNull();
  expect(screen.queryByLabelText("시스템 알림 사용")).toBeNull();
});
