import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { deferred } from "../../support/deferred";
import type { CliInfo } from "../../../src/types";
import { invoke } from "@tauri-apps/api/core";
import { GuidePage } from "../../../src/features/guide/guide_page";
import { useAppStore } from "../../../src/stores/app_store";
import { resetAppStore } from "../../support/app_store";
import { makeCli, makeSettings, makeSnapshot } from "../../support/fixtures";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

beforeEach(() => {
  resetAppStore();
  vi.mocked(invoke).mockReset();
});

it("원터치 설정에만 물음표를 표시하고 이동 버튼에 마우스 설명을 둔다", () => {
  const navigate = vi.fn();
  render(<GuidePage navigate={navigate} />);
  expect(screen.queryByRole("button", { name: "설정 열기 도움말" })).toBeNull();
  expect(
    screen.getByRole("button", { name: "설정 열기" }).getAttribute("title"),
  ).toBeTruthy();
  const help = screen.getByRole("button", { name: "원터치 설정 도움말" });
  fireEvent.click(help);
  expect(screen.getByRole("tooltip").textContent).toContain("기본 에이전트");
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.keyDown(help, { key: "Escape" });
  expect(screen.queryByRole("tooltip")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "설정 열기" }));
  expect(navigate).toHaveBeenCalledWith("settings");
});

it("원터치 설정은 선택한 CLI를 기본값으로 저장하고 확인 결과를 보여준다", async () => {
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
  render(<GuidePage navigate={vi.fn()} />);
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
  expect(await within(dialog).findByText("로그인이 필요합니다.")).toBeTruthy();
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
