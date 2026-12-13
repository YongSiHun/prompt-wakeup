import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { SettingsPanel } from "../../../src/features/settings/settings_panel";
import { useAppStore } from "../../../src/stores/app_store";
import { deferred } from "../../support/deferred";
import type { CliInfo } from "../../../src/types";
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

it("보관 기간을 비워도 기존 기간으로 다른 설정을 저장한다", async () => {
  useAppStore.setState({
    data: makeSnapshot({ settings: makeSettings({ retention_days: 180 }) }),
  });
  render(<SettingsPanel />);
  fireEvent.change(
    screen.getByRole("spinbutton", { name: "실행 기록 보관 기간" }),
    {
      target: { value: "" },
    },
  );
  fireEvent.change(screen.getByLabelText("화면 색상"), {
    target: { value: "dark" },
  });
  fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));

  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("save_settings", {
      settings: expect.objectContaining({ retention_days: 180, theme: "dark" }),
    }),
  );
});

it("기본 에이전트를 연결 해제하면 선택 안 함이 표시된다", async () => {
  resetAppStore({ clis: [makeCli()] });
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "uninstall_cli")
      return makeCli({ available: false, executable_path: "" });
    if (command === "snapshot")
      return makeSnapshot({ settings: makeSettings({ default_cli: null }) });
    return { auth: "signed_in", directory_issue: null };
  });
  render(<SettingsPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Codex CLI 연결 해제" }));
  const dialog = screen.getByRole("dialog", { name: "CLI 연결을 해제할까요?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "연결 해제" }));

  const select = screen.getByLabelText("기본 AI 에이전트") as HTMLSelectElement;
  await waitFor(() =>
    expect(select.selectedOptions[0]?.text).toBe("선택 안 함"),
  );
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

it("원터치 설정은 선택한 CLI를 기본값으로 저장하고 확인 결과를 보여준다", async () => {
  resetAppStore();
  const cli = makeCli({
    kind: "claude",
    executable_path: "C:/test/claude.cmd",
  });
  const installation = deferred<CliInfo>();
  vi.mocked(invoke).mockImplementation(async (command) => {
    switch (command) {
      case "install_cli":
        return installation.promise;
      case "open_cli_login":
        return;
      case "snapshot":
        return makeSnapshot({
          settings: makeSettings({ default_cli: "claude" }),
        });
      case "check_cli_setup":
        return { auth: "login_required", directory_issue: null };
      default:
        throw new Error("Unexpected command " + command);
    }
  });
  render(<SettingsPanel />);
  fireEvent.click(screen.getByRole("button", { name: "원터치 설정" }));
  const dialog = screen.getByRole("dialog", { name: "원터치 설정" });
  fireEvent.change(within(dialog).getByLabelText("기본으로 사용할 CLI"), {
    target: { value: "claude" },
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "기본 에이전트로 설정" }),
  );

  const installing = within(dialog).getByText("설치·연결", { selector: "li" });
  expect(installing.getAttribute("aria-current")).toBe("step");
  expect(installing.getAttribute("aria-busy")).toBe("true");
  installation.resolve(cli);
  expect(
    await within(dialog).findByText("열린 창에서 계정에 로그인하세요."),
  ).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith("open_cli_login", {
    kind: "claude",
    path: cli.executable_path,
  });
  expect(
    within(dialog).queryByRole("button", { name: "닫기 도움말" }),
  ).toBeNull();
  expect(invoke).toHaveBeenCalledWith("install_cli", {
    kind: "claude",
    makeDefault: true,
  });
  expect(useAppStore.getState().data!.settings.default_cli).toBe("claude");
  expect(useAppStore.getState().clis).toContainEqual(cli);
});
