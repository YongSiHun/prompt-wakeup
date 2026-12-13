import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { CliCatalog } from "../../../src/features/ai_clis/cli_catalog";
import { useAppStore } from "../../../src/stores/app_store";
import { makeCli, makeSnapshot } from "../../support/fixtures";
import { resetAppStore } from "../../support/app_store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

beforeEach(() => {
  resetAppStore();
  vi.mocked(invoke).mockReset();
});

it("설치가 감지되지 않아도 선택한 종류에 경로를 등록한다", async () => {
  const cli = makeCli({
    kind: "claude",
    executable_path: "C:/custom/claude.exe",
  });
  vi.mocked(invoke).mockImplementation(async (command) =>
    command === "manual_cli"
      ? cli
      : { auth: "signed_in", directory_issue: null },
  );
  render(<CliCatalog />);
  fireEvent.click(
    screen.getByRole("button", { name: "CLI 에이전트 직접 연결" }),
  );
  fireEvent.change(screen.getByLabelText("AI 에이전트"), {
    target: { value: cli.kind },
  });
  fireEvent.change(screen.getByLabelText("파일 위치"), {
    target: { value: "  " + cli.executable_path + "  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "연결하기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(invoke).toHaveBeenCalledWith("manual_cli", {
    kind: cli.kind,
    path: cli.executable_path,
  });
  expect(screen.getByText(cli.executable_path)).toBeTruthy();
  expect(await screen.findByText("로그인을 확인했습니다.")).toBeTruthy();
});

it("재탐색 버튼이 탐색을 요청한다", () => {
  const detect = vi.fn();
  useAppStore.setState({ detect });
  render(<CliCatalog />);
  fireEvent.click(
    screen.getByRole("button", { name: "CLI 에이전트 다시 찾기" }),
  );
  expect(detect).toHaveBeenCalledOnce();
});

it("확인에 실패한 경로와 수정 동작을 해당 CLI에 표시한다", () => {
  useAppStore.setState({
    clis: [
      makeCli({
        kind: "gemini",
        executable_path: "C:/missing/gemini.exe",
        available: false,
        validation_error: "실행 파일 없음",
      }),
    ],
  });
  render(<CliCatalog />);
  const row = screen.getByText("Gemini CLI").closest("article")!;
  expect(within(row).getByText("실행 파일 없음")).toBeTruthy();
  expect(
    within(row).getByRole("button", { name: "Gemini CLI 설정" }),
  ).toBeTruthy();
});

it("경로 검증 실패는 편집 창에 표시한다", async () => {
  vi.mocked(invoke).mockRejectedValue("버전을 확인하지 못했습니다.");
  render(<CliCatalog />);
  fireEvent.click(screen.getByRole("button", { name: "Codex CLI 설치·연결" }));
  fireEvent.change(screen.getByLabelText("파일 위치"), {
    target: { value: "C:/tools/codex.exe" },
  });
  fireEvent.click(screen.getByRole("button", { name: "연결하기" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "버전을 확인하지 못했습니다.",
  );
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("CLI를 설치해 연결한 뒤 로그인 여부를 확인한다", async () => {
  const cli = makeCli({
    executable_path: "C:/PromptWakeup/clis/codex/codex.cmd",
  });
  let signedIn = false;
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "install_cli") return cli;
    if (command === "open_cli_login") return;
    if (command === "check_cli_setup") {
      return {
        auth: signedIn ? "signed_in" : "login_required",
        directory_issue: null,
      };
    }
    throw new Error("Unexpected command " + command);
  });
  render(<CliCatalog />);
  fireEvent.click(screen.getByRole("button", { name: "Codex CLI 설치·연결" }));
  fireEvent.click(screen.getByRole("button", { name: "설치하고 연결" }));

  const loginMessage = await waitFor(() =>
    within(screen.getByRole("dialog", { name: "Codex CLI 연결" })).getByText(
      "열린 창에서 계정에 로그인하세요.",
    ),
  );
  const dialog = loginMessage.closest("dialog")!;
  expect(within(dialog).getByText("로그인이 필요합니다.")).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith("open_cli_login", {
    kind: "codex",
    path: cli.executable_path,
  });
  expect(invoke).toHaveBeenCalledWith("install_cli", {
    kind: "codex",
    makeDefault: false,
  });
  expect(screen.getByText(cli.executable_path)).toBeTruthy();
  signedIn = true;
  fireEvent(window, new Event("focus"));
  expect(
    await within(dialog).findByText("로그인을 확인했습니다."),
  ).toBeTruthy();
});
it("앱에서 설치한 CLI만 제거할 수 있고 제거 후 목록을 갱신한다", async () => {
  const installed = makeCli({ managed_install: true });
  const external = makeCli({ kind: "claude" });
  useAppStore.setState({ clis: [installed, external] });
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "check_cli_setup")
      return { auth: "signed_in", directory_issue: null };
    if (command === "uninstall_cli")
      return makeCli({ available: false, executable_path: "", version: null });
    if (command === "snapshot") return makeSnapshot();
    throw new Error("Unexpected command " + command);
  });

  render(<CliCatalog />);
  expect(
    screen.queryByRole("button", { name: "Claude Code 설치 제거" }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Codex CLI 설치 제거" }));
  const confirmation = screen.getByRole("dialog", {
    name: "CLI 설치를 제거할까요?",
  });
  fireEvent.click(
    within(confirmation).getByRole("button", { name: "설치 제거" }),
  );
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Codex CLI 설치·연결" }),
    ).toBeTruthy();
  });
  expect(invoke).toHaveBeenCalledWith("uninstall_cli", { kind: "codex" });
});
