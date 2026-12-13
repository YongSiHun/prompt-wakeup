import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GuidePage } from "../../../src/features/guide/guide_page";

it("CLI 연결, 작업 예약, 결과 확인 방법을 예시 화면과 함께 안내한다", () => {
  const navigate = vi.fn();
  render(<GuidePage navigate={navigate} />);

  expect(screen.getByText("CLI 연결과 로그인 확인 예시")).toBeTruthy();
  expect(screen.getByText("프로젝트 테스트 예약 입력 예시")).toBeTruthy();
  expect(screen.getByText("테스트 완료와 실행 결과 예시")).toBeTruthy();
  expect(screen.getByText(/Git으로 관리하는 프로젝트 폴더/)).toBeTruthy();
  expect(screen.getAllByRole("figure")).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "원터치 설정" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "설정 열기" }));
  expect(navigate).toHaveBeenCalledWith("settings");
  fireEvent.click(screen.getByRole("button", { name: "예약 작업 열기" }));
  expect(navigate).toHaveBeenCalledWith("schedules");
  fireEvent.click(screen.getByRole("button", { name: "실행 기록 열기" }));
  expect(navigate).toHaveBeenCalledWith("executions");
});
