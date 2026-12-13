import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { ScheduleForm } from "../../../src/features/schedules/schedule_form";
import { useAppStore } from "../../../src/stores/app_store";
import { makeCli, makeExecution, makeSchedule } from "../../support/fixtures";
import { resetAppStore } from "../../support/app_store";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
beforeEach(() => {
  resetAppStore({
    clis: [makeCli()],
    refresh: vi.fn().mockResolvedValue(undefined),
  });
  vi.mocked(invoke)
    .mockReset()
    .mockImplementation(async (command) =>
      command === "check_cli_setup"
        ? { auth: "signed_in", directory_issue: null }
        : undefined,
    );
});
it("여러 줄 프롬프트와 실행 시각을 저장한다", async () => {
  const onClose = vi.fn();
  render(<ScheduleForm onClose={onClose} />);
  fireEvent.change(screen.getByLabelText("작업 이름"), {
    target: { value: "예약 테스트" },
  });
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: '한글 " $() &\n두 번째 줄' },
  });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(invoke).toHaveBeenCalledWith("save_schedule", {
    id: null,
    input: expect.objectContaining({
      name: "예약 테스트",
      prompt: '한글 " $() &\n두 번째 줄',
      scheduled_at: expect.any(String),
    }),
  });
});
it("예약 수정 시 기존 값과 CLI 경로를 유지한다", async () => {
  const schedule = makeSchedule({
    name: "기존 작업",
    cli_path: "C:/original/codex.exe",
  });
  render(<ScheduleForm schedule={schedule} onClose={() => {}} />);
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "기존 작업",
  );
  expect(screen.getByText(schedule.cli_path)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("save_schedule", {
      id: schedule.id,
      input: expect.objectContaining({ cli_path: schedule.cli_path }),
    }),
  );
});
it("저장 실패 시 폼을 닫지 않는다", async () => {
  vi.mocked(invoke).mockRejectedValue("저장 실패");
  const onClose = vi.fn();
  render(<ScheduleForm schedule={makeSchedule()} onClose={onClose} />);
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  expect((await screen.findByRole("alert")).textContent).toBe("저장 실패");
  expect(onClose).not.toHaveBeenCalled();
});

it("CLI 기본 선택 없이 제목을 미리 채우고 실제 사용 가능한 CLI만 표시한다", () => {
  const data = useAppStore.getState().data!;
  useAppStore.setState({
    data: { ...data, settings: { ...data.settings, default_cli: null } },
    clis: [
      makeCli(),
      makeCli({ kind: "claude", available: false, executable_path: "" }),
    ],
  });
  render(<ScheduleForm onClose={() => {}} />);
  expect(
    (screen.getByLabelText("AI 에이전트") as HTMLSelectElement).value,
  ).toBe("");
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "새 예약 작업",
  );
  expect(screen.getByRole("option", { name: "Codex CLI" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: /Claude Code/ })).toBeNull();
  expect(screen.getByRole("heading", { name: "새 예약" })).toBeTruthy();
});
it("시분초는 숫자 입력으로 저장하고 잘못된 범위를 거부한다", async () => {
  render(<ScheduleForm schedule={makeSchedule()} onClose={() => {}} />);
  const hour = screen.getByLabelText("시") as HTMLInputElement;
  const minute = screen.getByLabelText("분") as HTMLInputElement;
  expect(hour.type).toBe("text");
  expect(hour.inputMode).toBe("numeric");
  fireEvent.change(hour, { target: { value: "24" } });
  expect(hour.checkValidity()).toBe(false);
  fireEvent.change(hour, { target: { value: "1" } });
  fireEvent.change(minute, { target: { value: "60" } });
  expect(minute.checkValidity()).toBe(false);
  fireEvent.change(minute, { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("초"), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "save_schedule",
      expect.objectContaining({
        input: expect.objectContaining({
          local_time: "2037-01-01T01:02:03",
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      }),
    ),
  );
});

it("감지된 CLI가 없어도 예약 폼에서 CLI를 등록하고 경로를 선택한다", async () => {
  const cli = makeCli({
    kind: "claude",
    executable_path: "C:/custom/claude.exe",
  });
  const data = useAppStore.getState().data!;
  useAppStore.setState({
    data: { ...data, settings: { ...data.settings, default_cli: null } },
    clis: [],
    refresh: vi.fn().mockResolvedValue(undefined),
  });
  vi.mocked(invoke).mockImplementation(async (command) =>
    command === "check_cli_setup"
      ? { auth: "signed_in", directory_issue: null }
      : cli,
  );
  render(<ScheduleForm onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "CLI 연결" }));
  const editor = screen.getByRole("dialog", { name: "CLI 에이전트 연결" });
  expect(
    (within(editor).getByLabelText("AI 에이전트") as HTMLSelectElement).value,
  ).toBe("");
  fireEvent.change(within(editor).getByLabelText("AI 에이전트"), {
    target: { value: cli.kind },
  });
  fireEvent.change(within(editor).getByLabelText("파일 위치"), {
    target: { value: cli.executable_path },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "연결하기" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "CLI 에이전트 연결" }),
    ).toBeNull(),
  );
  expect(
    (screen.getByLabelText("AI 에이전트") as HTMLSelectElement).value,
  ).toBe(cli.kind);
  expect(screen.getByText(cli.executable_path)).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith("manual_cli", {
    kind: cli.kind,
    path: cli.executable_path,
  });
});

it("취소된 예약과 무관하게 번호 없는 기본 이름을 표시한다", () => {
  const data = useAppStore.getState().data!;
  useAppStore.setState({
    data: {
      ...data,
      schedules: [
        makeSchedule({ name: "새 예약 작업 12", status: "canceled" }),
      ],
    },
  });
  render(<ScheduleForm onClose={() => {}} />);
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "새 예약 작업",
  );
});
it("다른 예약과 같은 이름도 공백을 정리해서 저장한다", async () => {
  const data = useAppStore.getState().data!;
  useAppStore.setState({
    data: {
      ...data,
      schedules: [makeSchedule({ id: "other", name: "중복 이름" })],
    },
  });
  render(<ScheduleForm schedule={makeSchedule()} onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText("작업 이름"), {
    target: { value: " 중복 이름 " },
  });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "save_schedule",
      expect.objectContaining({
        input: expect.objectContaining({ name: "중복 이름" }),
      }),
    ),
  );
});
it("설치된 데스크톱 에이전트를 CLI보다 먼저 표시하고 앱으로 예약한다", async () => {
  const app = {
    name: "Codex Desktop",
    path: "shell:AppsFolder\\OpenAI.Codex_test!App",
  };
  useAppStore.setState({ installedApps: [app] });
  render(<ScheduleForm onClose={() => {}} />);
  const chooser = screen.getByLabelText("AI 에이전트") as HTMLSelectElement;
  expect(Array.from(chooser.options).map((option) => option.text)).toEqual([
    "AI 에이전트 선택",
    "Codex Desktop",
    "Codex CLI",
  ]);
  fireEvent.change(chooser, { target: { value: "app:installed:" + app.path } });
  expect(
    screen.getByText("화면 잠금을 풀어야 합니다.", { selector: "strong" }),
  ).toBeTruthy();
  expect(screen.queryByLabelText("작업 폴더")).toBeNull();
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: "테스트 요청\n두 번째 줄" },
  });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "save_schedule",
      expect.objectContaining({
        input: expect.objectContaining({
          desktop: expect.objectContaining({ ...app, send_shortcut: "Enter" }),
          prompt: "테스트 요청\n두 번째 줄",
        }),
      }),
    ),
  );
  const input = vi
    .mocked(invoke)
    .mock.calls.find(([command]) => command === "save_schedule")?.[1] as {
    input: object;
  };
  expect(input.input).not.toHaveProperty("working_directory");
  expect(input.input).not.toHaveProperty("cli");
});

it("일반 데스크톱 앱을 이름으로 찾아 예약 화면에서 바로 연결한다", async () => {
  const app = {
    id: "editor-1",
    name: "메모장",
    path: "C:/Windows/notepad.exe",
    window_title: "",
    prepare_shortcut: "",
    send_shortcut: "Enter",
  };
  useAppStore.setState({
    installedApps: [app, { name: "다른 앱", path: "C:/Other.exe" }],
  });
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "save_desktop_app") return app;
    if (command === "check_cli_setup")
      return { auth: "signed_in", directory_issue: null };
  });
  render(<ScheduleForm onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "데스크톱 앱 추가" }));
  const editor = screen.getByRole("dialog", { name: "데스크톱 앱 추가" });
  fireEvent.change(within(editor).getByLabelText("앱 이름으로 검색"), {
    target: { value: "메모" },
  });
  expect(within(editor).queryByRole("option", { name: "다른 앱" })).toBeNull();
  fireEvent.change(within(editor).getByLabelText("설치된 앱"), {
    target: { value: app.path },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "저장" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "데스크톱 앱 추가" }),
    ).toBeNull(),
  );
  expect(
    (screen.getByLabelText("AI 에이전트") as HTMLSelectElement).value,
  ).toBe("app:" + app.id);
  expect(invoke).toHaveBeenCalledWith("save_desktop_app", {
    id: null,
    app: expect.objectContaining({ name: app.name, path: app.path }),
  });
});

it("공식 데스크톱 설치 페이지에서 돌아오면 설치된 앱을 연결할 수 있다", async () => {
  const app = {
    id: "gemini-desktop",
    name: "Gemini",
    path: "C:/Gemini/Gemini.exe",
    window_title: "",
    prepare_shortcut: "",
    send_shortcut: "Enter",
  };
  useAppStore.setState({ installedApps: [] });
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "installed_desktop_apps") return [app];
    if (command === "save_desktop_app") return app;
    if (command === "check_cli_setup")
      return { auth: "signed_in", directory_issue: null };
  });
  render(<ScheduleForm onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "데스크톱 앱 추가" }));
  const editor = screen.getByRole("dialog", { name: "데스크톱 앱 추가" });
  fireEvent.click(within(editor).getByText("데스크톱 앱 다운로드"));
  fireEvent.click(
    within(editor).getByRole("button", { name: "Gemini 다운로드" }),
  );
  expect(invoke).toHaveBeenCalledWith("open_setup_page", {
    page: "gemini_desktop",
  });
  expect(
    await within(editor).findByText("Gemini 설치를 마치고 돌아오세요."),
  ).toBeTruthy();

  fireEvent(window, new Event("focus"));
  await within(editor).findByText("로그인이 필요하면");
  expect(invoke).toHaveBeenCalledWith("open_desktop_app", { path: app.path });
  await within(editor).findByRole("option", { name: "Gemini" });
  fireEvent.change(within(editor).getByLabelText("설치된 앱"), {
    target: { value: app.path },
  });
  fireEvent.click(within(editor).getByRole("button", { name: "저장" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "데스크톱 앱 추가" }),
    ).toBeNull(),
  );
  expect(invoke).toHaveBeenCalledWith("save_desktop_app", {
    id: null,
    app: expect.objectContaining({ path: app.path }),
  });
});

it("공백만 입력한 프롬프트는 저장하지 않고 폼 안에 오류를 표시한다", async () => {
  render(<ScheduleForm onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: "   " },
  });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "AI에게 맡길 일을 적으세요.",
  );
  expect(invoke).not.toHaveBeenCalledWith("save_schedule", expect.anything());
});
it("수정 취소 시 저장하지 않은 내용의 유실을 확인한다", () => {
  const close = vi.fn();
  render(<ScheduleForm schedule={makeSchedule()} onClose={close} />);
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: "수정 내용" },
  });
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(close).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "계속 작성" }));
  expect(
    (screen.getByLabelText("요청 내용") as HTMLTextAreaElement).value,
  ).toBe("수정 내용");
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  fireEvent.click(screen.getByRole("button", { name: "저장하지 않고 닫기" }));
  expect(close).toHaveBeenCalledOnce();
});

it("예약과 실행 이력에 같은 이름이 있어도 번호를 붙이지 않는다", () => {
  const data = useAppStore.getState().data!;
  useAppStore.setState({
    data: {
      ...data,
      schedules: [makeSchedule({ name: "새 예약 작업" })],
      executions: [makeExecution({ name: "새 예약 작업 50" })],
    },
  });
  render(<ScheduleForm onClose={() => {}} />);
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "새 예약 작업",
  );
});

it("변경하지 않은 예약은 확인 없이 닫는다", () => {
  const close = vi.fn();
  render(<ScheduleForm onClose={close} />);
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(close).toHaveBeenCalledOnce();
});

it("예약 작성 중 탐색한 기본 CLI를 선택하고 입력을 유지한다", () => {
  useAppStore.setState({ clis: [] });
  render(<ScheduleForm onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText("작업 이름"), {
    target: { value: "작성 중" },
  });
  act(() => useAppStore.setState({ clis: [makeCli()] }));
  expect(
    (screen.getByLabelText("AI 에이전트") as HTMLSelectElement).value,
  ).toBe("codex");
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "작성 중",
  );
});
