import { useEffect, useId, useRef, type ComponentProps } from "react";
import { HelpTip } from "../../components/guided_button";
import {
  isCliKind,
  MAX_SCHEDULE_AGENTS,
  type AgentId,
  type AgentRole,
  type CliInfo,
} from "../../types";
import { CliReadiness } from "../ai_clis/cli_readiness";
import { availableClis, cliName } from "../ai_clis/cli_service";
import {
  agentPath,
  emptyAgent,
  memberCount,
  type AgentDraft,
  type RoleDraft,
} from "./schedule_draft";

type FieldAttributes = Pick<
  ComponentProps<"fieldset">,
  "name" | "aria-invalid" | "aria-describedby"
>;

export function ScheduleAgentsField({
  agents,
  clis,
  scanning,
  onChange,
  ...attributes
}: {
  agents: AgentDraft[];
  clis: CliInfo[];
  scanning: boolean;
  onChange: (agents: AgentDraft[]) => void;
} & FieldAttributes) {
  const id = useId();
  const field = useRef<HTMLFieldSetElement>(null);
  const nextRoleId = useRef(
    Math.max(
      -1,
      ...agents.flatMap((agent) => agent.roles.map((role) => role.id)),
    ) + 1,
  );
  const focusRole = useRef<number | null>(null);
  const selected = agents.filter((agent) => agentPath(agent, clis));
  const visible = [
    ...new Set([
      ...availableClis(clis).map((cli) => cli.kind),
      ...selected.map((agent) => agent.cli),
    ]),
  ];
  const count = memberCount(selected);
  const hasLeader = selected.some((agent) =>
    agent.roles.some((role) => role.role === "orchestrator"),
  );

  useEffect(() => {
    if (focusRole.current === null) return;
    field.current
      ?.querySelector<HTMLElement>('[data-role-id="' + focusRole.current + '"]')
      ?.focus();
    focusRole.current = null;
  }, [agents]);

  function saveSelection(next: AgentDraft[]) {
    if (memberCount(next) === 1) {
      onChange(
        next.map((agent) => ({
          ...agent,
          roles: agent.roles.map((role) => ({ ...role, role: "worker" })),
        })),
      );
      return;
    }
    onChange(next);
  }

  function updateAgent(next: AgentDraft) {
    saveSelection(
      selected.some((agent) => agent.cli === next.cli)
        ? selected.map((agent) => (agent.cli === next.cli ? next : agent))
        : [...selected, next],
    );
  }

  function toggleAgent(cli: AgentId, checked: boolean) {
    saveSelection(
      checked
        ? [...selected, emptyAgent(cli)]
        : selected.filter((agent) => agent.cli !== cli),
    );
  }

  function addRole(agent: AgentDraft) {
    const next = nextRoleId.current++;
    focusRole.current = next;
    updateAgent({
      ...agent,
      roles: [...agent.roles, { id: next, role: "worker", nickname: "" }],
    });
  }

  return (
    <fieldset
      {...attributes}
      ref={field}
      className="schedule-agents"
      aria-labelledby={id}
    >
      <div className="field-label-row">
        <span className="field-label" id={id}>
          AI 에이전트
        </span>
        <HelpTip
          label="AI 에이전트"
          text="여러 에이전트를 선택하고 오케스트레이션을 할 수 있다"
        />
      </div>
      {visible.length === 0 && (
        <p className="hint">
          {scanning
            ? "설치된 CLI 찾는 중…"
            : "설정의 CLI 에이전트에서 사용할 CLI를 연결해 주세요."}
        </p>
      )}
      {visible.map((cli) => {
        const chosen = selected.find((agent) => agent.cli === cli);
        const agent = chosen ?? emptyAgent(cli);
        return (
          <AgentRow
            key={cli}
            agent={agent}
            name={cliName(
              cli,
              clis.find((info) => info.kind === cli)?.custom?.name,
            )}
            path={chosen ? agentPath(chosen, clis) : ""}
            chosen={Boolean(chosen)}
            count={count}
            hasLeader={hasLeader}
            onToggle={(checked) => toggleAgent(cli, checked)}
            onAdd={() => addRole(agent)}
            onChange={(roles) => updateAgent({ ...agent, roles })}
          />
        );
      })}
      {count > 1 && !hasLeader && (
        <p className="hint">+ 버튼으로 오케스트레이터를 한 명 지정하세요.</p>
      )}
      {count >= MAX_SCHEDULE_AGENTS && (
        <p className="hint">AI 에이전트는 최대 30개까지 추가할 수 있습니다.</p>
      )}
    </fieldset>
  );
}

function AgentRow({
  agent,
  name,
  path,
  chosen,
  count,
  hasLeader,
  onToggle,
  onAdd,
  onChange,
}: {
  agent: AgentDraft;
  name: string;
  path: string;
  chosen: boolean;
  count: number;
  hasLeader: boolean;
  onToggle: (checked: boolean) => void;
  onAdd: () => void;
  onChange: (roles: RoleDraft[]) => void;
}) {
  const atLimit = count >= MAX_SCHEDULE_AGENTS;
  return (
    <div className="schedule-agent" role="group" aria-label={name}>
      <div className="schedule-agent-heading">
        <label className="schedule-checkbox">
          <input
            type="checkbox"
            checked={chosen}
            disabled={atLimit && !chosen}
            onChange={(event) => onToggle(event.target.checked)}
          />
          {name}
        </label>
        <button
          type="button"
          className="schedule-role-add"
          title={name + " 역할과 별명 추가"}
          aria-label={name + " 역할과 별명 추가"}
          disabled={atLimit && (!chosen || agent.roles.length > 0)}
          onClick={onAdd}
        >
          +
        </button>
      </div>
      {agent.roles.map((role) => (
        <RoleRow
          key={role.id}
          role={role}
          name={name}
          single={count === 1}
          leaderDisabled={hasLeader && role.role !== "orchestrator"}
          onChange={(next) =>
            onChange(
              agent.roles.map((item) => (item.id === role.id ? next : item)),
            )
          }
          onRemove={() =>
            onChange(agent.roles.filter((item) => item.id !== role.id))
          }
        />
      ))}
      {path && <AgentPath cli={agent.cli} path={path} />}
    </div>
  );
}

function RoleRow({
  role,
  name,
  single,
  leaderDisabled,
  onChange,
  onRemove,
}: {
  role: RoleDraft;
  name: string;
  single: boolean;
  leaderDisabled: boolean;
  onChange: (role: RoleDraft) => void;
  onRemove: () => void;
}) {
  return (
    <div className="schedule-role">
      {!single && (
        <label>
          역할
          <select
            data-role-id={role.id}
            value={role.role}
            onChange={(event) =>
              onChange({ ...role, role: event.target.value as AgentRole })
            }
          >
            <option value="worker">워커 · 작업 실행</option>
            <option value="orchestrator" disabled={leaderDisabled}>
              오케스트레이터 · 작업 배정
            </option>
          </select>
        </label>
      )}
      <label>
        별명
        <input
          data-role-id={single ? role.id : undefined}
          value={role.nickname}
          maxLength={100}
          onChange={(event) =>
            onChange({ ...role, nickname: event.target.value })
          }
        />
      </label>
      <button
        type="button"
        aria-label={name + " 역할과 별명 제거"}
        onClick={onRemove}
      >
        제거
      </button>
    </div>
  );
}

function AgentPath({ cli, path }: { cli: AgentId; path: string }) {
  return (
    <>
      <details className="agent-location">
        <summary>CLI 실행 파일</summary>
        <code>{path}</code>
      </details>
      {isCliKind(cli) && <CliReadiness kind={cli} path={path} compact />}
    </>
  );
}
