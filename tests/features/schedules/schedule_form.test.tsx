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
import { open } from "@tauri-apps/plugin-dialog";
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
  const executable = screen.getByText(schedule.cli_path);
  expect(
    screen.getByText("CLI 실행 파일").closest("details")?.contains(executable),
  ).toBe(true);
  expect(executable.closest("details")?.open).toBe(false);
  expect(
    executable.compareDocumentPosition(screen.getByLabelText("작업 폴더")),
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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
    screen.getByRole<HTMLInputElement>("checkbox", { name: "Codex CLI" })
      .checked,
  ).toBe(false);
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "새 예약 작업",
  );
  expect(screen.queryByRole("checkbox", { name: "Claude Code" })).toBeNull();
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

it("시·분이 비면 시간 조절을 막고 빈 초는 00으로 처리한다", () => {
  render(<ScheduleForm onClose={() => {}} />);
  const hour = screen.getByLabelText<HTMLInputElement>("시");
  const minute = screen.getByLabelText<HTMLInputElement>("분");
  const second = screen.getByLabelText<HTMLInputElement>("초");
  const later = screen.getByRole<HTMLButtonElement>("button", {
    name: "1초 늦추기",
  });

  for (const field of [hour, minute]) {
    fireEvent.change(field, { target: { value: "" } });
    expect(later.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "3" } });
  }
  fireEvent.change(second, { target: { value: "" } });
  fireEvent.click(later);
  expect([hour.value, minute.value, second.value]).toEqual(["03", "03", "01"]);
});

it("새 예약 입력칸의 버튼으로 날짜와 시분초를 조절해 저장한다", async () => {
  render(<ScheduleForm onClose={() => {}} />);
  const fields = within(
    screen.getByRole("group", { name: "실행 날짜와 시간" }),
  );
  const date = fields.getByLabelText<HTMLInputElement>("날짜");
  const hour = fields.getByLabelText<HTMLInputElement>("시");
  const minute = fields.getByLabelText<HTMLInputElement>("분");
  const second = fields.getByLabelText<HTMLInputElement>("초");
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: "남은 작업을 실행해 주세요." },
  });
  fireEvent.change(date, { target: { value: "2040-02-28" } });
  fireEvent.change(hour, { target: { value: "23" } });
  fireEvent.change(minute, { target: { value: "59" } });
  fireEvent.change(second, { target: { value: "59" } });

  fireEvent.click(fields.getByRole("button", { name: "1초 늦추기" }));
  expect([date.value, hour.value, minute.value, second.value]).toEqual([
    "2040-02-29",
    "00",
    "00",
    "00",
  ]);

  fireEvent.click(fields.getByRole("button", { name: "1분 앞당기기" }));
  expect([date.value, hour.value, minute.value, second.value]).toEqual([
    "2040-02-28",
    "23",
    "59",
    "00",
  ]);

  fireEvent.click(fields.getByRole("button", { name: "1일 늦추기" }));
  expect(date.value).toBe("2040-02-29");
  fireEvent.click(fields.getByRole("button", { name: "1시간 늦추기" }));
  expect(invoke).not.toHaveBeenCalledWith("save_schedule", expect.anything());

  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "save_schedule",
      expect.objectContaining({
        input: expect.objectContaining({ local_time: "2040-03-01T00:59:00" }),
      }),
    ),
  );
});

it("CLI 연결은 설정에서 안내하고 예약 양식에서는 작업 폴더를 고르게 한다", () => {
  useAppStore.setState({ clis: [] });
  render(<ScheduleForm onClose={() => {}} />);
  expect(
    screen.getByText("설정의 CLI 에이전트에서 사용할 CLI를 연결해 주세요."),
  ).toBeTruthy();
  expect(screen.getByLabelText("작업 폴더")).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: /데스크톱 앱 추가|CLI 연결/ }),
  ).toBeNull();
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
it("필수 시각을 비웠을 때 해당 입력으로 안내한다", () => {
  render(<ScheduleForm schedule={makeSchedule()} onClose={() => {}} />);
  const minute = screen.getByLabelText("분");
  fireEvent.change(minute, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));

  expect(screen.getByRole("alert").textContent).toBe(
    "날짜와 시·분을 입력하세요.",
  );
  expect(document.activeElement).toBe(minute);
  expect(invoke).not.toHaveBeenCalledWith("save_schedule", expect.anything());
});

it("작업 이름과 초를 비워도 예약을 저장한다", async () => {
  render(<ScheduleForm schedule={makeSchedule()} onClose={() => {}} />);
  const second = screen.getByLabelText("초");
  fireEvent.change(screen.getByLabelText("작업 이름"), {
    target: { value: "" },
  });
  fireEvent.change(second, { target: { value: "5" } });
  fireEvent.change(second, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));

  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith(
      "save_schedule",
      expect.objectContaining({
        input: expect.objectContaining({
          name: "",
          local_time: expect.stringMatching(/:00$/),
        }),
      }),
    ),
  );
});

it("작업 폴더를 바꿔도 로그인 확인을 다시 시작하지 않는다", async () => {
  vi.useFakeTimers();
  try {
    render(<ScheduleForm onClose={() => {}} />);
    await act(async () => {});
    expect(screen.queryByText("로그인을 확인했습니다.")).toBeNull();
    fireEvent.change(screen.getByLabelText("작업 폴더"), {
      target: { value: "C:/문서 폴더" },
    });
    await act(async () => vi.advanceTimersByTime(500));

    expect(
      vi
        .mocked(invoke)
        .mock.calls.filter(([command]) => command === "check_cli_setup"),
    ).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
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
    screen.getByRole<HTMLInputElement>("checkbox", { name: "Codex CLI" })
      .checked,
  ).toBe(true);
  expect((screen.getByLabelText("작업 이름") as HTMLInputElement).value).toBe(
    "작성 중",
  );
});

function addRole(name: string) {
  const button = screen.getByRole("button", {
    name: name + " 역할과 별명 추가",
  });
  fireEvent.click(button);
  const row = within(button.parentElement!.parentElement!);
  return {
    get role() {
      return row.getByLabelText<HTMLSelectElement>("역할");
    },
    nickname: row.getByLabelText<HTMLInputElement>("별명"),
  };
}

it("역할 추가 버튼으로 지정한 오케스트레이터와 여러 워커를 한 요청으로 저장한다", async () => {
  const custom = "11111111-1111-4111-8111-111111111111";
  useAppStore.setState({
    clis: [
      makeCli(),
      makeCli({ kind: "gemini", executable_path: "C:/tools/gemini.cmd" }),
      makeCli({ kind: "claude", executable_path: "C:/tools/claude.exe" }),
      makeCli({
        kind: custom,
        custom: { name: "직접 연결", arguments: [] },
        executable_path: "C:/tools/custom.exe",
      }),
    ],
  });
  render(<ScheduleForm onClose={() => {}} />);
  expect(screen.queryByLabelText("역할")).toBeNull();

  const codex = addRole("Codex CLI");
  expect(screen.queryByLabelText("역할")).toBeNull();
  fireEvent.change(codex.nickname, { target: { value: "구현 담당" } });
  const gemini = addRole("Gemini CLI");
  fireEvent.change(gemini.role, { target: { value: "orchestrator" } });
  fireEvent.change(gemini.nickname, { target: { value: "지휘자" } });
  const claude = addRole("Claude Code");
  expect(
    within(claude.role).getByRole<HTMLOptionElement>("option", {
      name: /오케스트레이터/,
    }).disabled,
  ).toBe(true);
  addRole("직접 연결");

  vi.mocked(open).mockResolvedValueOnce(["C:/자료 폴더", "C:/공유"]);
  fireEvent.click(screen.getByRole("button", { name: "+ 추가 작업 폴더" }));
  expect(await screen.findByText("C:/자료 폴더")).toBeTruthy();
  expect(screen.getByText("C:/공유")).toBeTruthy();

  expect(screen.getAllByLabelText("작업 이름")).toHaveLength(1);
  expect(screen.getAllByLabelText("날짜")).toHaveLength(1);
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: "구현 담당이 고치고 Claude가 검토해 주세요." },
  });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("save_schedule", {
      id: null,
      input: expect.objectContaining({
        cli: "codex",
        role: "worker",
        nickname: "구현 담당",
        participants: [
          expect.objectContaining({
            cli: "gemini",
            role: "orchestrator",
            nickname: "지휘자",
          }),
          expect.objectContaining({ cli: "claude", role: "worker" }),
          expect.objectContaining({ cli: custom, role: "worker" }),
        ],
        additional_directories: ["C:/자료 폴더", "C:/공유"],
        prompt: "구현 담당이 고치고 Claude가 검토해 주세요.",
      }),
    }),
  );
});

it("다른 에이전트를 해제하면 남은 오케스트레이터를 워커로 바꾼다", () => {
  useAppStore.setState({
    clis: [
      makeCli(),
      makeCli({ kind: "gemini", executable_path: "C:/tools/gemini.cmd" }),
    ],
  });
  render(
    <ScheduleForm
      schedule={makeSchedule({
        role: "orchestrator",
        participants: [
          { cli: "gemini", cli_path: "C:/tools/gemini.cmd", role: "worker" },
        ],
      })}
      onClose={() => {}}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "Gemini CLI" }));
  expect(screen.queryByLabelText("역할")).toBeNull();
});

it("에이전트와 작업 폴더 옆 버튼에서 도움말을 연다", () => {
  render(<ScheduleForm onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "AI 에이전트 도움말" }));
  expect(screen.getByRole("tooltip").textContent).toBe(
    "여러 에이전트를 선택하고 오케스트레이션을 할 수 있다",
  );
  fireEvent.pointerDown(
    screen.getByRole("button", { name: "작업 폴더 도움말" }),
  );
  fireEvent.click(screen.getByRole("button", { name: "작업 폴더 도움말" }));
  expect(screen.getByRole("tooltip").textContent).toBe(
    "에이전트가 접근할 수 있는 폴더를 지정해주세요",
  );
});

it("Gemini 권한 도움말을 열고 선택 해제 시 권한을 제외한다", async () => {
  useAppStore.setState({
    clis: [
      makeCli(),
      makeCli({ kind: "gemini", executable_path: "C:/tools/gemini.cmd" }),
    ],
  });
  const close = vi.fn();
  render(<ScheduleForm onClose={close} />);
  const gemini = screen.getByRole("checkbox", { name: "Gemini CLI" });
  fireEvent.click(gemini);
  const summary = screen.getByText("Gemini 실행 권한");
  expect(summary.closest("details")?.open).toBe(false);
  fireEvent.click(summary);
  for (const label of ["파일 편집 자동 승인", "Gemini 작업 폴더 신뢰"]) {
    const button = screen.getByRole("button", { name: label + " 도움말" });
    fireEvent.click(button);
    expect(screen.getByRole("tooltip").textContent).toContain("Gemini");
    fireEvent.keyDown(button, { key: "Escape" });
    const option = screen.getByLabelText<HTMLInputElement>(label);
    expect(option.checked).toBe(false);
    fireEvent.click(option);
  }
  fireEvent.click(gemini);
  fireEvent.change(screen.getByLabelText("요청 내용"), {
    target: { value: "확인" },
  });
  fireEvent.click(screen.getByRole("button", { name: "예약 저장" }));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  const payload = vi
    .mocked(invoke)
    .mock.calls.find(([cmd]) => cmd === "save_schedule")?.[1];
  expect(payload).not.toHaveProperty("input.trust_gemini_workspace");
  expect(payload).not.toHaveProperty("input.approve_edits");
});
