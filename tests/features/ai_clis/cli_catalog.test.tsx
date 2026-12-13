import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { CliCatalog } from "../../../src/features/ai_clis/cli_catalog";
import { useAppStore } from "../../../src/stores/app_store";
import { makeCli, makeSnapshot } from "../../support/fixtures";
import { resetAppStore } from "../../support/app_store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

beforeEach(() => {
  resetAppStore();
  vi.mocked(invoke).mockReset();
  vi.mocked(open).mockReset();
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

it("선택한 에이전트에 여러 스킬과 MCP 파일을 추가하고 제거한다", async () => {
  const oldSkill = "C:/skills/old.md";
  const reviewSkill = "C:/skills/review/SKILL.md";
  const styleSkill = "C:/skills/style/SKILL.md";
  const mcpFiles = ["C:/mcp/one.toml", "C:/mcp/two.json"];
  const stored = { skill_files: [oldSkill], mcp_files: [] };
  vi.mocked(invoke).mockResolvedValue(stored);
  vi.mocked(open)
    .mockResolvedValueOnce([reviewSkill, styleSkill, oldSkill])
    .mockResolvedValueOnce(mcpFiles);
  render(<CliCatalog />);
  fireEvent.click(screen.getByRole("button", { name: "Codex CLI 스킬·MCP" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "스킬 파일 추가" }),
  );
  const dialog = screen.getByRole("dialog", { name: "Codex CLI 스킬·MCP" });
  await screen.findByText(styleSkill);
  expect(within(dialog).getAllByText(oldSkill)).toHaveLength(1);
  fireEvent.click(
    within(dialog).getByRole("button", { name: oldSkill + " 제거" }),
  );
  fireEvent.click(
    within(dialog).getByRole("button", { name: "MCP 설정 파일 추가" }),
  );
  await screen.findByText(mcpFiles[1]!);
  expect(open).toHaveBeenLastCalledWith({
    multiple: true,
    title: "MCP 설정 파일 선택",
    filters: [{ name: "MCP 설정 파일 선택", extensions: ["toml", "json"] }],
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "저장" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  expect(invoke).toHaveBeenCalledWith("agent_integrations", { kind: "codex" });
  expect(invoke).toHaveBeenCalledWith("save_agent_integrations", {
    kind: "codex",
    integrations: {
      skill_files: [reviewSkill, styleSkill],
      mcp_files: mcpFiles,
    },
  });
});

it("새로고침 버튼이 설치 탐지를 요청한다", () => {
  const detect = vi.fn();
  useAppStore.setState({ detect });
  render(<CliCatalog />);
  fireEvent.click(
    screen.getByRole("button", { name: "CLI 에이전트 새로고침" }),
  );
  expect(detect).toHaveBeenCalledOnce();
});

it("새로고침으로 경로가 같은 CLI의 로그인 상태도 확인한다", async () => {
  const cli = makeCli();
  let signedIn = false;
  useAppStore.setState({ clis: [cli] });
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "detect_clis") return [cli];
    if (command === "check_cli_setup")
      return {
        auth: signedIn ? "signed_in" : "login_required",
        directory_issue: null,
      };
    throw new Error("Unexpected command " + command);
  });
  render(<CliCatalog />);
  expect(await screen.findByText("로그인이 필요합니다.")).toBeTruthy();

  signedIn = true;
  fireEvent.click(
    screen.getByRole("button", { name: "CLI 에이전트 새로고침" }),
  );
  expect(await screen.findByText("로그인을 확인했습니다.")).toBeTruthy();
});

it("직접 입력으로 이름, 경로, 실행 인수를 등록한다", async () => {
  const cli = makeCli({
    kind: "6ed7fc0f-72eb-4803-828c-865a4d5cf128",
    executable_path: "C:/tools/agent.exe",
    custom: { name: "팀 CLI", arguments: ["--headless", "two words"] },
  });
  vi.mocked(invoke).mockResolvedValue(cli);
  render(<CliCatalog />);
  fireEvent.click(
    screen.getByRole("button", { name: "CLI 에이전트 직접 연결" }),
  );
  fireEvent.change(screen.getByLabelText("AI 에이전트"), {
    target: { value: "custom" },
  });
  fireEvent.change(screen.getByLabelText("에이전트 이름"), {
    target: { value: "팀 CLI" },
  });
  fireEvent.change(screen.getByLabelText("파일 위치"), {
    target: { value: cli.executable_path },
  });
  fireEvent.change(screen.getByLabelText("실행 인수 (선택)"), {
    target: { value: "--headless\ntwo words" },
  });
  fireEvent.click(screen.getByRole("button", { name: "연결하기" }));

  expect(await screen.findByRole("heading", { name: "팀 CLI" })).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith("register_custom_cli", {
    id: null,
    cli: { ...cli.custom, executable_path: cli.executable_path },
  });
});

it("대기 예약이 있을 때 연결 해제 확인 창에 취소 안내를 표시한다", async () => {
  useAppStore.setState({ clis: [makeCli()] });
  const error =
    "이 에이전트를 사용하는 대기 중인 예약이 있습니다. 해당 예약을 먼저 취소해 주세요.";
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "uninstall_cli") throw new Error(error);
    return { auth: "signed_in", directory_issue: null };
  });
  render(<CliCatalog />);
  fireEvent.click(screen.getByRole("button", { name: "Codex CLI 연결 해제" }));
  const dialog = screen.getByRole("dialog", { name: "CLI 연결을 해제할까요?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "연결 해제" }));
  expect((await within(dialog).findByRole("alert")).textContent).toBe(error);
  expect(screen.getByText("C:/tools/codex.exe")).toBeTruthy();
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
it("앱에서 설치한 CLI는 제거할 수 있고 외부 CLI는 연결을 해제할 수 있다", async () => {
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
    screen.getByRole("button", { name: "Claude Code 연결 해제" }),
  ).toBeTruthy();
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
