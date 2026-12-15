import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GuidePage } from "../../../src/features/guide/guide_page";

it("CLI 연결, 작업 예약, 결과 확인 방법을 예시 화면과 함께 안내한다", () => {
  const navigate = vi.fn();
  render(<GuidePage navigate={navigate} />);

  expect(screen.getByText("CLI 연결과 로그인 확인 예시")).toBeTruthy();
  expect(screen.getByText("프로젝트 테스트 예약 입력 예시")).toBeTruthy();
  expect(screen.getByText("테스트 완료와 실행 결과 예시")).toBeTruthy();
  expect(screen.getByText(/빈 폴더를 선택해도 됩니다/)).toBeTruthy();
  expect(screen.getByText(/별명과 역할을 부여하여/)).toBeTruthy();
  expect(
    screen.getByRole("heading", {
      name: "데스크톱 앱에서 진행한 작업 이어서 하기",
    }),
  ).toBeTruthy();
  expect(screen.getByText("딥 링크 복사")).toBeTruthy();
  expect(screen.getAllByRole("figure")).toHaveLength(3);
  expect(
    screen.getByRole("heading", { name: "스킬·MCP 사용 조건" }),
  ).toBeTruthy();
  expect(
    screen.getByText(/스킬 파일 합계 1 MB, MCP 설정 파일 합계 1 MB/),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "원터치 설정" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "설정 열기" }));
  expect(navigate).toHaveBeenCalledWith("settings");
  fireEvent.click(screen.getByRole("button", { name: "설정으로 이동" }));
  expect(navigate).toHaveBeenNthCalledWith(2, "settings");
  fireEvent.click(screen.getByRole("button", { name: "예약 작업 열기" }));
  expect(navigate).toHaveBeenCalledWith("schedules");
  fireEvent.click(screen.getByRole("button", { name: "실행 기록 열기" }));
  expect(navigate).toHaveBeenCalledWith("executions");
});
