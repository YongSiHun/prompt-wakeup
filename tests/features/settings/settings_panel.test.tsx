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
it.each([
  ["ChatGPT · Codex", "codex_desktop", "ChatGPT"],
  ["Claude Desktop", "claude_desktop", "Claude"],
  ["Gemini", "gemini_desktop", "Gemini"],
])(
  "%s 설치가 감지되면 앱을 열고 실행 조건을 확인할 수 있다",
  async (label, page, name) => {
    const app = { name, path: "C:/test/" + name + ".exe" };
    vi.mocked(invoke).mockImplementation(async (command) => {
      if (command === "installed_desktop_apps") return [app];
    });
    render(<SettingsPanel />);
    const desktop = within(
      screen.getByRole("region", { name: "데스크톱 에이전트" }),
    );
    fireEvent.click(
      desktop.getByRole("button", { name: label + " 설치·연결" }),
    );
    const editor = within(
      screen.getByRole("dialog", { name: label + " 연결" }),
    );
    fireEvent.click(editor.getByRole("button", { name: label + " 다운로드" }));
    await editor.findByText(label + " 설치를 마치고 돌아오세요.");
    expect(invoke).toHaveBeenCalledWith("open_setup_page", { page });

    fireEvent(window, new Event("focus"));
    expect(await editor.findByText("로그인이 필요하면")).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith("open_desktop_app", { path: app.path });
    fireEvent.click(editor.getByRole("button", { name: "준비 확인" }));
    expect(
      await editor.findByText("실행 조건을 확인했습니다. 연결하기를 누르세요."),
    ).toBeTruthy();
    expect(
      editor.getByRole<HTMLButtonElement>("button", { name: "연결하기" })
        .disabled,
    ).toBe(false);
  },
);

it("두 목록에서 연결 상태와 설정 동작을 같은 위치에 표시한다", async () => {
  const chatgpt = { name: "ChatGPT", path: "C:/Apps/ChatGPT.exe" };
  const custom = {
    id: "custom",
    name: "메모 도우미",
    path: "C:/Apps/Notes.exe",
    window_title: "",
    prepare_shortcut: "",
    send_shortcut: "Enter",
  };
  useAppStore.setState({
    installedApps: [chatgpt],
    clis: [makeCli()],
    data: makeSnapshot({ desktop_apps: [custom] }),
  });
  render(<SettingsPanel />);

  const desktop = within(
    screen.getByRole("region", { name: "데스크톱 에이전트" }),
  );
  const cli = within(screen.getByRole("region", { name: "CLI 에이전트" }));
  expect(
    desktop
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(["ChatGPT", "Claude Desktop", "Gemini", "메모 도우미"]);
  expect(
    cli
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent),
  ).toEqual(["Codex CLI", "Claude Code", "Gemini CLI"]);

  const desktopRow = within(
    desktop.getByRole("heading", { name: "ChatGPT" }).closest("article")!,
  );
  const cliRow = within(
    cli.getByRole("heading", { name: "Codex CLI" }).closest("article")!,
  );
  expect(desktopRow.getByText("연결됨")).toBeTruthy();
  expect(cliRow.getByText("연결됨")).toBeTruthy();
  expect(
    desktopRow.getByRole("button", { name: "ChatGPT 설정" }).textContent,
  ).toBe("설정");
  expect(
    cliRow.getByRole("button", { name: "Codex CLI 설정" }).textContent,
  ).toBe("설정");
  expect(await desktopRow.findByText("실행 조건을 확인했습니다.")).toBeTruthy();
  expect(await cliRow.findByText("로그인을 확인했습니다.")).toBeTruthy();
});
