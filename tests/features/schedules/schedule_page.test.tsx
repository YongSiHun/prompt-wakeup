import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { SchedulePage } from "../../../src/features/schedules/schedule_page";
import { useAppStore } from "../../../src/stores/app_store";
import { makeSchedule, makeSnapshot } from "../../support/fixtures";
import { resetAppStore } from "../../support/app_store";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

beforeEach(() => {
  resetAppStore({ refresh: vi.fn().mockResolvedValue(undefined) });
  vi.mocked(invoke).mockReset().mockResolvedValue(undefined);
});

function showSchedule() {
  useAppStore.setState({ data: makeSnapshot({ schedules: [makeSchedule()] }) });
  render(<SchedulePage />);
}

function openCancellation() {
  fireEvent.click(
    screen.getByRole("button", { name: "예약 테스트 예약 취소" }),
  );
  return screen.getByRole("dialog", { name: "예약을 취소할까요?" });
}

it("취소하거나 놓친 예약은 접힌 목록에서 확인할 수 있다", () => {
  useAppStore.setState({
    data: makeSnapshot({
      schedules: [
        makeSchedule(),
        makeSchedule({ id: "missed", name: "놓친 작업", status: "missed" }),
        makeSchedule({
          id: "canceled",
          name: "취소한 작업",
          status: "canceled",
        }),
        makeSchedule({
          id: "completed",
          name: "완료된 작업",
          status: "completed",
        }),
      ],
    }),
  });
  render(<SchedulePage />);
  expect(screen.getByText("예약 테스트")).toBeTruthy();
  expect(screen.queryByText("놓친 작업")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /취소하거나 놓친 예약/ }));
  expect(screen.getByText("놓친 작업")).toBeTruthy();
  expect(screen.getByText("취소한 작업")).toBeTruthy();
  expect(screen.queryByText("완료된 작업")).toBeNull();
});

it("확인한 뒤에만 선택한 예약의 취소를 요청한다", async () => {
  showSchedule();
  const dialog = openCancellation();
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "예약 취소" }));
  await waitFor(() =>
    expect(invoke).toHaveBeenCalledWith("schedule_action", {
      id: "job-1",
      action: "cancel",
    }),
  );
});

it("대기 작업이 없으면 새 예약 버튼을 하나만 표시한다", () => {
  render(<SchedulePage />);
  expect(screen.getByRole("button", { name: "새 예약" })).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "예정된 작업이 없습니다" }),
  ).toBeTruthy();
});

it("수정을 요청할 때만 예약의 프롬프트를 읽는다", async () => {
  vi.mocked(invoke).mockResolvedValue(
    makeSchedule({ prompt: "편집할 프롬프트" }),
  );
  showSchedule();
  expect(invoke).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "예약 테스트 예약 수정" }),
  );
  expect(
    (await screen.findByLabelText<HTMLInputElement>("요청 내용")).value,
  ).toBe("편집할 프롬프트");
  expect(invoke).toHaveBeenCalledWith("schedule_details", { id: "job-1" });
});

it("확인 창에서 예약을 유지할 수 있다", () => {
  showSchedule();
  const dialog = openCancellation();
  fireEvent.click(within(dialog).getByRole("button", { name: "예약 유지" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(invoke).not.toHaveBeenCalled();
});

it("취소 저장에 실패하면 확인 창에 오류를 표시한다", async () => {
  vi.mocked(invoke).mockRejectedValue("예약을 저장하지 못했습니다.");
  showSchedule();
  const dialog = openCancellation();
  fireEvent.click(within(dialog).getByRole("button", { name: "예약 취소" }));
  expect((await within(dialog).findByRole("alert")).textContent).toBe(
    "예약을 저장하지 못했습니다.",
  );
});

it("같은 초에 예약한 작업을 실제 실행 시각순으로 표시한다", () => {
  const later = makeSchedule({
    id: "later",
    name: "나중 작업",
    scheduled_at: "2037-01-01T00:00:00.500Z",
  });
  useAppStore.setState({
    data: makeSnapshot({ schedules: [later, makeSchedule()] }),
  });
  render(<SchedulePage />);
  expect(
    within(screen.getAllByRole("article")[0]).getByRole("heading").textContent,
  ).toBe("예약 테스트");
});
