// 시각 · 로컬 시차 적용
function localDate(date: Date): Date {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
}

// 변환 · 로컬 시각 입력값 생성
export const localInput = (date: Date) =>
  localDate(date).toISOString().slice(0, 19);

// 검증 · 유효한 미래 시각을 UTC로 변환
export function utcFromLocal(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localInput(date) !== value)
    throw new Error("존재하지 않는 시각입니다. 날짜와 시간을 확인하세요.");
  if (date.getTime() <= Date.now())
    throw new Error("현재 시각보다 이후로 예약하세요.");
  return date.toISOString();
}

const dateTimeFormat = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

// 문구 · 로컬 시각을 한국어로 표시
export function formatTime(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp)
    ? dateTimeFormat.format(timestamp)
    : "시각 정보 없음";
}

// 문구 · 남은 시간의 표시 단위 선택
export function remaining(value: number, now: number): string {
  const seconds = Math.ceil((value - now) / 1000);
  if (!Number.isFinite(seconds)) return "시각 정보 없음";
  if (seconds <= 0) return "예약 시각 지남";
  if (seconds >= 86_400)
    return (
      Math.floor(seconds / 86_400) +
      "일 " +
      Math.floor((seconds % 86_400) / 3600) +
      "시간 남음"
    );
  if (seconds >= 3600)
    return (
      Math.floor(seconds / 3600) +
      "시간 " +
      Math.floor((seconds % 3600) / 60) +
      "분 남음"
    );
  if (seconds >= 60)
    return Math.floor(seconds / 60) + "분 " + (seconds % 60) + "초 남음";
  return seconds + "초 남음";
}
