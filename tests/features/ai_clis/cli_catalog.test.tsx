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
import { makeCli } from "../../support/fixtures";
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
  vi.mocked(invoke).mockResolvedValue(cli);
  render(<CliCatalog />);
  fireEvent.click(
    screen.getByRole("button", { name: "Claude Code 설치·연결" }),
  );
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
});

it("재탐색 버튼이 탐색을 요청한다", () => {
  const detect = vi.fn();
  useAppStore.setState({ detect });
  render(<CliCatalog />);
  fireEvent.click(
    screen.getByRole("button", { name: "설치된 CLI 에이전트 찾기" }),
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
    within(row).getByRole("button", { name: "Gemini CLI 연결 변경" }),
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

  expect(await screen.findByText("CLI 로그인이 필요합니다.")).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith("install_cli", {
    kind: "codex",
    makeDefault: false,
  });
  expect(screen.getByText(cli.executable_path)).toBeTruthy();
  signedIn = true;
  fireEvent.click(screen.getByRole("button", { name: "준비 다시 확인" }));
  expect(
    await screen.findByText("CLI에 저장된 인증을 확인했습니다."),
  ).toBeTruthy();
});
