import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { SettingsPanel } from "../../../src/features/settings/settings_panel";
import { useAppStore } from "../../../src/stores/app_store";
import { resetAppStore } from "../../support/app_store";
import { makeCli, makeSettings, makeSnapshot } from "../../support/fixtures";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

beforeEach(() => {
  resetAppStore({ refresh: vi.fn().mockResolvedValue(undefined) });
  vi.mocked(invoke)
    .mockReset()
    .mockImplementation(async (command) =>
      command === "check_cli_setup"
        ? { auth: "signed_in", directory_issue: null }
        : undefined,
    );
});

it("테마를 변경해도 아직 탐지되지 않은 기본 CLI를 보존한다", async () => {
  useAppStore.setState({
    data: makeSnapshot({ settings: makeSettings({ default_cli: "claude" }) }),
    clis: [makeCli()],
  });
  render(<SettingsPanel />);
  const select = screen.getByLabelText("기본 AI 에이전트") as HTMLSelectElement;
  expect(select.value).toBe("claude");
  expect(
    screen.getByRole("option", { name: "Claude Code · 저장된 선택" }),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText("화면 색상"), {
    target: { value: "dark" },
  });
  fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
  await waitFor(() =>
    expect(screen.getByText("설정을 저장했습니다.")).toBeTruthy(),
  );
  expect(invoke).toHaveBeenCalledWith("save_settings", {
    settings: expect.objectContaining({ default_cli: "claude", theme: "dark" }),
  });
});

it("기본값을 비운 설정은 사용 가능한 CLI만 선택할 수 있다", () => {
  useAppStore.setState({
    data: makeSnapshot({ settings: makeSettings({ default_cli: null }) }),
    clis: [makeCli({ available: false })],
  });
  render(<SettingsPanel />);
  expect(
    (screen.getByLabelText("기본 AI 에이전트") as HTMLSelectElement).options,
  ).toHaveLength(1);
});
