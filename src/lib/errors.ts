// 오류 · 예외를 사용자용 문구로 변환
export function errorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message.trim()) return cause.message;
  if (typeof cause === "string" && cause.trim()) return cause;
  return "작업을 처리하지 못했습니다.";
}
