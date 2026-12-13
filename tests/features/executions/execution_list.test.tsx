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
import { ExecutionList } from "../../../src/features/executions/execution_list";
import { useAppStore } from "../../../src/stores/app_store";
import {
  makeExecution,
  makeOutput,
  makeSnapshot,
} from "../../support/fixtures";
import { resetAppStore } from "../../support/app_store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

beforeEach(() => {
  resetAppStore({ refresh: vi.fn().mockResolvedValue(undefined) });
  vi.mocked(invoke)
    .mockReset()
    .mockImplementation(async (command, args) => {
      if (command === "execution_prompt") return { source: "unavailable" };
      if (command !== "execution_output") return undefined;
      const id = args && "id" in args ? args.id : undefined;
      return makeOutput(
        id === "run-1" ? "첫 작업 stdout\n첫 작업 stderr" : "둘째 결과",
      );
    });
});

it("펼친 이력에 해당하는 출력만 요청하고 작업별로 분리해 표시한다", async () => {
  useAppStore.setState({
    data: makeSnapshot({
      executions: [
        makeExecution(),
        makeExecution({ id: "run-2", name: "둘째 작업" }),
      ],
    }),
  });
  render(<ExecutionList />);
  expect(screen.queryByLabelText("첫 작업 실행 결과")).toBeNull();
  expect(invoke).not.toHaveBeenCalledWith("execution_output", {
    id: "run-1",
    knownRevision: null,
  });
  const first = screen.getByRole("article", { name: "첫 작업 실행 기록" });
  fireEvent.click(within(first).getByRole("button", { name: "자세히 보기" }));
  await waitFor(() =>
    expect(screen.getByLabelText("첫 작업 실행 결과").textContent).toContain(
      "첫 작업 stderr",
    ),
  );
  expect(screen.getByLabelText("둘째 작업 실행 결과").textContent).toBe(
    "둘째 결과",
  );
});

it("종료된 작업만 삭제할 수 있다", async () => {
  useAppStore.setState({
    data: makeSnapshot({
      executions: [
        makeExecution({
          id: "done",
          name: "완료 작업",
          status: "completed",
          ended_at: "2026-01-01T00:01:00Z",
        }),
        makeExecution(),
      ],
    }),
  });
  render(<ExecutionList />);
  expect(
    screen.queryByRole("button", { name: "첫 작업 실행 기록 삭제" }),
  ).toBeNull();
  const done = screen.getByRole("article", { name: "완료 작업 실행 기록" });
  fireEvent.click(within(done).getByRole("button", { name: "자세히 보기" }));
  fireEvent.click(
    within(done).getByRole("button", { name: "완료 작업 실행 기록 삭제" }),
  );
  const dialog = screen.getByRole("dialog", {
    name: "실행 기록을 삭제할까요?",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "기록 삭제" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("delete_execution", { id: "done" }),
  );
});

it("삭제된 예약의 실행 오류와 오류 번호도 표시한다", () => {
  showRecord({
    status: "failed",
    ended_at: "2026-01-01T00:01:00Z",
    exit_code: 7,
    error: "권한 거부",
  });
  expect(screen.getByText("권한 거부")).toBeTruthy();
  expect(screen.getByText("실패")).toBeTruthy();
  expect(screen.getByText(/오류 번호 7/)).toBeTruthy();
});

it.each(["canceled", "failed"] as const)(
  "%s 기록을 확인한 뒤 다시 실행한다",
  async (status) => {
    showRecord({ status, can_retry: true, ended_at: "2026-01-01T00:01:00Z" });
    fireEvent.click(screen.getByRole("button", { name: "첫 작업 다시 실행" }));
    const dialog = screen.getByRole("dialog", {
      name: "이 작업을 다시 실행할까요?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "다시 실행" }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("retry_execution", { id: "run-1" }),
    );
  },
);

it("Gemini의 알려진 두 경고만 실행 결과 미리보기에서 숨긴다", async () => {
  vi.mocked(invoke).mockResolvedValueOnce(
    makeOutput(
      [
        "Warning: 256-color support not detected. Using a terminal with at least 256-color support is recommended for a better visual experience.",
        "Ripgrep is not available. Falling back to GrepTool.",
        "Warning: 다른 경고",
        "Gemini 실행 결과",
      ].join("\r\n"),
    ),
  );
  showRecord({
    cli: "gemini",
    status: "completed",
    ended_at: "2026-01-01T00:01:00Z",
  });
  await screen.findByText(/Gemini 실행 결과/);
  expect(screen.getByLabelText("첫 작업 실행 결과").textContent).toBe(
    "Warning: 다른 경고\nGemini 실행 결과",
  );
});

it("기록이 없으면 빈 상태를 표시한다", () => {
  render(<ExecutionList />);
  expect(
    screen.getByRole("heading", { name: "실행 기록이 없습니다" }),
  ).toBeTruthy();
});

it("프롬프트를 요청할 때 실행 당시 원문을 읽는다", async () => {
  const prompt = "한글 ' \" & <script>\n다음 줄";
  vi.mocked(invoke)
    .mockResolvedValueOnce(makeOutput("출력"))
    .mockResolvedValueOnce({ source: "recorded", text: prompt });
  showRecord();
  expect(screen.queryByLabelText("첫 작업 요청 내용")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "요청 내용 보기" }));
  expect((await screen.findByLabelText("첫 작업 요청 내용")).textContent).toBe(
    prompt,
  );
  expect(invoke).toHaveBeenCalledWith("execution_prompt", { id: "run-1" });
});

it("이전 기록이 현재 예약의 프롬프트를 가져왔음을 표시한다", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce(makeOutput("출력"))
    .mockResolvedValueOnce({ source: "schedule", text: "현재 예약 내용" });
  showRecord();
  fireEvent.click(screen.getByRole("button", { name: "요청 내용 보기" }));
  expect((await screen.findByLabelText("첫 작업 요청 내용")).textContent).toBe(
    "현재 예약 내용",
  );
  expect(
    screen.getByText(/현재 예약에 저장된 요청 내용을 보여 줍니다/),
  ).toBeTruthy();
});

it("원문이 없는 이력에 프롬프트 부재를 표시한다", async () => {
  showRecord();
  fireEvent.click(screen.getByRole("button", { name: "요청 내용 보기" }));
  expect(await screen.findByText("저장된 요청 내용이 없습니다.")).toBeTruthy();
});

it.each([
  {
    status: "completed" as const,
    ended_at: "2026-01-01T00:01:00Z",
    expected: "완료",
  },
  {
    status: "failed" as const,
    ended_at: "2026-01-01T00:01:00Z",
    expected: "실패",
  },
  { status: "launched" as const, ended_at: null, expected: "실행 중" },
  {
    status: "unknown" as const,
    ended_at: "2026-01-01T00:01:00Z",
    expected: "결과를 알 수 없음",
  },
])(
  "작업 제목 옆에 상태 $expected 를 표시한다",
  ({ status, ended_at, expected }) => {
    showRecord({ status, ended_at });
    expect(screen.getByText(expected)).toBeTruthy();
    expect(
      screen
        .getByRole("heading", { name: "첫 작업" })
        .parentElement?.querySelector(".badge"),
    ).toBeTruthy();
  },
);

it("이전 이력은 더 보기로 표시하고 펼칠 때 출력을 읽는다", async () => {
  const executions = Array.from({ length: 21 }, (_, index) =>
    makeExecution({
      id: "run-" + index,
      name: "작업 " + index,
      status: "completed",
      ended_at: "2026-01-01T00:01:00Z",
    }),
  );
  const loadOlder = vi.fn(async () => {
    useAppStore.setState({ data: makeSnapshot({ executions }) });
  });
  useAppStore.setState({
    data: makeSnapshot({
      executions: executions.slice(1),
      has_more_executions: true,
    }),
    loadOlderExecutions: loadOlder,
  });
  render(<ExecutionList />);
  expect(screen.getAllByRole("article")).toHaveLength(20);
  fireEvent.click(screen.getByRole("button", { name: "이전 기록 더 보기" }));
  expect(loadOlder).toHaveBeenCalledOnce();
  expect(screen.getAllByRole("article")).toHaveLength(21);
  const oldest = screen.getByRole("article", { name: "작업 0 실행 기록" });
  expect(invoke).not.toHaveBeenCalledWith("execution_output", {
    id: "run-0",
    knownRevision: null,
  });
  fireEvent.click(within(oldest).getByRole("button", { name: "자세히 보기" }));
  expect(await screen.findByLabelText("작업 0 실행 결과")).toBeTruthy();
});

// 테스트 · 새 실행이 추가돼도 출력 조회는 기존에 펼친 이력만 수행
it("새 이력이 도착해도 추가 출력 조회를 자동으로 시작하지 않는다", async () => {
  showRecord();
  await screen.findByText(/첫 작업 stdout/);
  const latest = makeExecution({ id: "run-2", name: "새 작업" });
  act(() => {
    useAppStore.setState({
      data: makeSnapshot({ executions: [makeExecution(), latest] }),
    });
  });
  expect(screen.queryByLabelText("새 작업 실행 결과")).toBeNull();
  expect(invoke).not.toHaveBeenCalledWith("execution_output", {
    id: "run-2",
    knownRevision: null,
  });
});

// 테스트 · 단일 실행 기록 열기
function showRecord(overrides: Parameters<typeof makeExecution>[0] = {}) {
  useAppStore.setState({
    data: makeSnapshot({ executions: [makeExecution(overrides)] }),
  });
  render(<ExecutionList />);
}
