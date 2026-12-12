import type { ExecutionRecord, Status } from "../types";

type BadgeStatus = Status | ExecutionRecord["status"];

const labels: Record<BadgeStatus, string> = {
  pending: "예정",
  launching: "시작 중",
  launched: "실행 중",
  completed: "완료",
  input_sent: "입력 전달",
  failed: "실패",
  canceled: "취소됨",
  missed: "예약 놓침",
  unknown: "결과 확인 중",
  tracking_unavailable: "결과를 알 수 없음",
};

// UI · 예약과 실행 상태 표시
export function StatusBadge({ status }: { status: BadgeStatus }) {
  return <span className={"badge " + status}>{labels[status]}</span>;
}
