import type {
  Schedule,
  Settings,
  CliInfo,
  AgentValue,
  ScheduleInput,
} from "../../types";
import { errorMessage } from "../../lib/errors";
import { localInput, utcFromLocal } from "../../lib/time";
import { availableClis } from "../ai_clis/cli_service";
export interface ScheduleDraft {
  name: string;
  agent: AgentValue;
  cliPath: string;
  directory: string;
  prompt: string;
  time: string;
}

type ScheduleField = Exclude<keyof ScheduleDraft, "cliPath">;

export class ScheduleInputError extends Error {
  constructor(
    public readonly field: ScheduleField,
    message: string,
  ) {
    super(message);
  }
}

// 입력 · 신규 및 수정 예약 초깃값
export function initialDraft(
  schedule: Schedule | undefined,
  settings: Settings,
): ScheduleDraft {
  if (schedule) {
    return {
      agent: schedule.cli,
      cliPath: schedule.cli_path,
      directory: schedule.working_directory,
      name: schedule.name,
      prompt: schedule.prompt,
      time: localInput(new Date(schedule.scheduled_at)),
    };
  }
  const nextHour = new Date(Date.now() + 3600_000);
  nextHour.setSeconds(0, 0);
  return {
    name: "새 예약 작업",
    agent: settings.default_cli ?? "",
    cliPath: "",
    directory: settings.default_directory,
    prompt: "",
    time: localInput(nextHour),
  };
}

// CLI · 예약에 사용할 실행 파일 경로
export function selectedCliPath(draft: ScheduleDraft, clis: CliInfo[]): string {
  return (
    draft.cliPath ||
    availableClis(clis).find((cli) => cli.kind === draft.agent)
      ?.executable_path ||
    ""
  );
}

function cliTarget(draft: ScheduleDraft, clis: CliInfo[]) {
  const cli = draft.agent;
  const path = selectedCliPath(draft, clis);
  if (!cli || !path) {
    const message =
      availableClis(clis).length > 0
        ? "AI 에이전트를 선택하세요."
        : "설정에서 사용할 CLI를 연결해 주세요.";
    throw new ScheduleInputError("agent", message);
  }
  if (!draft.directory.trim())
    throw new ScheduleInputError("directory", "작업 폴더를 선택해 주세요.");
  return { cli, cli_path: path, working_directory: draft.directory };
}

// 검증 · 예약 입력을 저장 형식으로 변환
export function buildInput(
  draft: ScheduleDraft,
  clis: CliInfo[],
): ScheduleInput {
  const name = draft.name.trim();
  if (new TextEncoder().encode(name).byteLength > 300)
    throw new ScheduleInputError("name", "작업 이름이 너무 깁니다.");
  const target = cliTarget(draft, clis);
  validatePrompt(draft.prompt);

  const { localTime, scheduledAt } = scheduleTime(draft.time);
  return {
    name,
    ...target,
    prompt: draft.prompt,
    scheduled_at: scheduledAt,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    local_time: localTime,
  };
}

// 검증 · 프롬프트 내용과 크기 확인
function validatePrompt(prompt: string) {
  if (!prompt.trim())
    throw new ScheduleInputError("prompt", "AI에게 맡길 일을 적으세요.");
  if (prompt.includes("\0"))
    throw new ScheduleInputError(
      "prompt",
      "요청 내용에 사용할 수 없는 문자가 있습니다.",
    );
  if (new TextEncoder().encode(prompt).byteLength > 1_000_000)
    throw new ScheduleInputError("prompt", "요청 내용이 너무 깁니다.");
}

// 변환 · 로컬 시각의 시분초 자리 맞춤
function scheduleTime(value: string) {
  const match = /^([^T]+)T([0-9]{1,2}):([0-9]{1,2}):([0-9]{0,2})$/.exec(value);
  if (!match)
    throw new ScheduleInputError("time", "날짜와 시·분을 입력하세요.");
  const [, date, ...parts] = match;
  const localTime =
    date + "T" + parts.map((part) => part.padStart(2, "0")).join(":");
  try {
    return { localTime, scheduledAt: utcFromLocal(localTime) };
  } catch (cause) {
    throw new ScheduleInputError("time", errorMessage(cause));
  }
}
