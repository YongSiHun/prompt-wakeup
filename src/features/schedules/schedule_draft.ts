import type {
  Schedule,
  Settings,
  CliInfo,
  CliKind,
  ScheduleInput,
} from "../../types";
import { localInput, utcFromLocal } from "../../lib/time";
import { availableClis } from "../ai_clis/cli_service";

export interface ScheduleDraft {
  name: string;
  cli: CliKind | "";
  cliPath: string;
  directory: string;
  prompt: string;
  time: string;
}

// 입력 · 신규 및 수정 예약 초깃값
export function initialDraft(
  schedule: Schedule | undefined,
  settings: Settings,
): ScheduleDraft {
  if (schedule) {
    return {
      name: schedule.name,
      cli: schedule.cli,
      cliPath: schedule.cli_path,
      directory: schedule.working_directory,
      prompt: schedule.prompt,
      time: localInput(new Date(schedule.scheduled_at)),
    };
  }
  return {
    name: "새 예약 작업",
    cli: settings.default_cli ?? "",
    cliPath: "",
    directory: settings.default_directory,
    prompt: "",
    time: localInput(new Date(Date.now() + 3600_000)),
  };
}

// CLI · 예약에 사용할 실행 파일 경로
export function selectedCliPath(draft: ScheduleDraft, clis: CliInfo[]): string {
  return (
    draft.cliPath ||
    availableClis(clis).find((cli) => cli.kind === draft.cli)
      ?.executable_path ||
    ""
  );
}

// 검증 · 예약 입력을 저장 형식으로 변환
export function buildInput(
  draft: ScheduleDraft,
  clis: CliInfo[],
): ScheduleInput {
  const name = draft.name.trim();
  if (!name) throw new Error("작업 이름을 입력하세요.");
  if (!draft.cli) throw new Error("AI 도구를 선택하세요.");
  const path = selectedCliPath(draft, clis);
  if (!path) throw new Error("사용할 AI 도구를 연결하세요.");
  validatePrompt(draft.prompt);

  const time = normalizeTime(draft.time);
  return {
    name,
    cli: draft.cli,
    cli_path: path,
    working_directory: draft.directory,
    prompt: draft.prompt,
    scheduled_at: utcFromLocal(time),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    local_time: time,
  };
}

// 검증 · 프롬프트 내용과 크기 확인
function validatePrompt(prompt: string) {
  if (!prompt.trim()) throw new Error("AI에게 맡길 일을 적으세요.");
  if (prompt.includes("\0"))
    throw new Error("요청 내용에 사용할 수 없는 문자가 있습니다.");
  if (new TextEncoder().encode(prompt).byteLength > 1_000_000)
    throw new Error("요청 내용이 너무 깁니다. 내용을 줄여 주세요.");
}

// 변환 · 로컬 시각의 시분초 자리 맞춤
function normalizeTime(value: string) {
  const [date, time = ""] = value.split("T");
  return (
    date +
    "T" +
    time
      .split(":")
      .map((part) => part.padStart(2, "0"))
      .join(":")
  );
}
