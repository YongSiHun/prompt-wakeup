import type {
  AgentId,
  AgentRole,
  CliInfo,
  Schedule,
  ScheduleAgent,
  ScheduleInput,
  Settings,
} from "../../types";
import { errorMessage } from "../../lib/errors";
import { localInput, utcFromLocal } from "../../lib/time";
import { availableClis } from "../ai_clis/cli_service";

export interface RoleDraft {
  id: number;
  role: AgentRole;
  nickname: string;
}

export interface AgentDraft {
  cli: AgentId;
  cliPath: string;
  roles: RoleDraft[];
}

export interface ScheduleDraft {
  name: string;
  agents: AgentDraft[];
  directory: string;
  additionalDirectories: string[];
  approveEdits: boolean;
  trustGeminiWorkspace: boolean;
  prompt: string;
  time: string;
}

type ScheduleField = "name" | "agents" | "directory" | "prompt" | "time";

export class ScheduleInputError extends Error {
  constructor(
    public readonly field: ScheduleField,
    message: string,
  ) {
    super(message);
  }
}

export function emptyAgent(cli: AgentId): AgentDraft {
  return { cli, cliPath: "", roles: [] };
}

export function initialDraft(
  schedule: Schedule | undefined,
  settings: Settings,
): ScheduleDraft {
  if (schedule) {
    return {
      name: schedule.name,
      agents: savedAgents(schedule),
      directory: schedule.working_directory,
      additionalDirectories: schedule.additional_directories ?? [],
      approveEdits: schedule.approve_edits ?? false,
      trustGeminiWorkspace: schedule.trust_gemini_workspace ?? false,
      prompt: schedule.prompt,
      time: localInput(new Date(schedule.scheduled_at)),
    };
  }

  const nextHour = new Date(Date.now() + 3600_000);
  nextHour.setSeconds(0, 0);
  return {
    name: "새 예약 작업",
    agents: settings.default_cli ? [emptyAgent(settings.default_cli)] : [],
    directory: settings.default_directory,
    additionalDirectories: [],
    approveEdits: false,
    trustGeminiWorkspace: false,
    prompt: "",
    time: localInput(nextHour),
  };
}

function savedAgents(schedule: Schedule): AgentDraft[] {
  const agents = new Map<AgentId, AgentDraft>();
  [schedule, ...(schedule.participants ?? [])].forEach((agent, id) => {
    const current = agents.get(agent.cli) ?? {
      ...emptyAgent(agent.cli),
      cliPath: agent.cli_path,
    };
    if (agent.role || agent.nickname) {
      current.roles.push({
        id,
        role: schedule.participants?.length
          ? (agent.role ?? "worker")
          : "worker",
        nickname: agent.nickname ?? "",
      });
    }
    agents.set(agent.cli, current);
  });
  return [...agents.values()];
}

export function agentPath(agent: AgentDraft, clis: CliInfo[]): string {
  return (
    agent.cliPath ||
    availableClis(clis).find((cli) => cli.kind === agent.cli)
      ?.executable_path ||
    ""
  );
}

function buildAgents(agents: AgentDraft[], clis: CliInfo[]): ScheduleAgent[] {
  const selected = agents.flatMap((agent) => agentEntries(agent, clis));
  if (selected.length === 0) {
    throw new ScheduleInputError(
      "agents",
      availableClis(clis).length
        ? "사용할 AI 에이전트를 선택하세요."
        : "설정에서 사용할 CLI를 연결해 주세요.",
    );
  }
  if (
    selected.length > 1 &&
    !selected.some((agent) => agent.role === "orchestrator")
  ) {
    throw new ScheduleInputError(
      "agents",
      "여러 에이전트를 쓰려면 오케스트레이터를 한 명 지정하세요.",
    );
  }
  return selected;
}

function agentEntries(agent: AgentDraft, clis: CliInfo[]): ScheduleAgent[] {
  const path = agentPath(agent, clis);
  if (!path) return [];
  const target = { cli: agent.cli, cli_path: path };
  if (agent.roles.length === 0) return [target];
  return agent.roles.map(({ role, nickname }) => ({
    ...target,
    role,
    nickname: nickname.trim(),
  }));
}

export function memberCount(agents: AgentDraft[]) {
  return agents.reduce(
    (count, agent) => count + Math.max(1, agent.roles.length),
    0,
  );
}

export function buildInput(
  draft: ScheduleDraft,
  clis: CliInfo[],
): ScheduleInput {
  const name = draft.name.trim();
  if (new TextEncoder().encode(name).byteLength > 300)
    throw new ScheduleInputError("name", "작업 이름이 너무 깁니다.");
  const [first, ...participants] = buildAgents(draft.agents, clis);
  const workspace = workspaceFields(draft, [first, ...participants]);
  validatePrompt(draft.prompt);
  const { localTime, scheduledAt } = scheduleTime(draft.time);
  return {
    ...first,
    ...(participants.length > 0 && { participants }),
    name,
    ...workspace,
    prompt: draft.prompt,
    scheduled_at: scheduledAt,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    local_time: localTime,
  };
}

function workspaceFields(draft: ScheduleDraft, agents: ScheduleAgent[]) {
  const gemini = agents.some((agent) => agent.cli === "gemini");
  const canEdit = gemini || agents.some((agent) => agent.cli === "claude");
  if (!draft.directory.trim())
    throw new ScheduleInputError("directory", "작업 폴더를 선택해 주세요.");
  const paths = draft.additionalDirectories.filter(
    (folder) => folder !== draft.directory,
  );
  return {
    working_directory: draft.directory,
    ...(paths.length > 0 && { additional_directories: paths }),
    ...(canEdit && draft.approveEdits && { approve_edits: true }),
    ...(gemini &&
      draft.trustGeminiWorkspace && { trust_gemini_workspace: true }),
  };
}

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
