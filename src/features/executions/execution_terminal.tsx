import { memo, useEffect, useId, useRef, useState } from "react";
import { ConfirmButton } from "../../components/confirm_button";
import { StatusBadge } from "../../components/status_badge";
import { formatTime } from "../../lib/time";
import { useAppStore } from "../../stores/app_store";
import type { ExecutionRecord } from "../../types";
import { agentGroupName } from "../ai_clis/cli_service";
import { ExecutionFile } from "./execution_file";
import { ExecutionPrompt } from "./execution_prompt";
import { useExecutionOutput } from "./use_execution_output";

const geminiWarnings = new Set([
  "Warning: 256-color support not detected. Using a terminal with at least 256-color support is recommended for a better visual experience.",
  "Ripgrep is not available. Falling back to GrepTool.",
]);

function displayedOutput(record: ExecutionRecord, output: string | null) {
  const hasGemini = [record, ...(record.participants ?? [])].some(
    (agent) => "cli" in agent && agent.cli === "gemini",
  );
  if (!output || !hasGemini) return output;
  return output
    .split(/\r?\n/)
    .filter((line) => !geminiWarnings.has(line.trim()))
    .join("\n");
}

// UI · 실행 이력 요약과 상세 전환
export const ExecutionTerminal = memo(function ExecutionTerminal({
  record,
  initiallyExpanded,
}: {
  record: ExecutionRecord;
  initiallyExpanded: boolean;
}) {
  const contentId = useId();
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const status =
    record.status === "unknown" && record.ended_at
      ? "tracking_unavailable"
      : record.status;

  return (
    <article className="execution-card" aria-label={record.name + " 실행 기록"}>
      <header className="execution-heading">
        <div>
          <div className="item-title">
            <h2>{record.name}</h2>
            <StatusBadge status={status} />
          </div>
          <p className="hint">
            {agentGroupName(record)} ·{" "}
            <time dateTime={record.started_at}>
              {formatTime(record.started_at)}
            </time>
          </p>
        </div>
        <button
          title="실행 기록의 상태, 오류와 출력을 펼치거나 접습니다."
          type="button"
          className="disclosure"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "접기" : "자세히 보기"}
        </button>
      </header>
      <div id={contentId} hidden={!expanded}>
        {expanded && <ExecutionDetails record={record} />}
      </div>
    </article>
  );
});

// UI · 이력 오류, 출력 및 프롬프트
function ExecutionDetails({ record }: { record: ExecutionRecord }) {
  return (
    <div className="execution-details">
      {record.error && <p className="notice error">{record.error}</p>}
      {record.status !== "canceled" && <ExecutionOutput record={record} />}
      <ExecutionPrompt id={record.id} name={record.name} />
      <ExecutionFooter record={record} />
    </div>
  );
}

// UI · CLI 출력과 스크롤 위치 관리
function ExecutionOutput({ record }: { record: ExecutionRecord }) {
  const { output, error, path, truncated, loading, retry } =
    useExecutionOutput(record);
  const viewport = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [output]);

  const emptyMessage = outputPlaceholder(
    loading,
    Boolean(error),
    Boolean(record.ended_at),
  );
  return (
    <section className="output">
      <h3>{"desktop_name" in record ? "입력 기록" : "실행 결과"}</h3>
      {"desktop_name" in record && (
        <p className="hint">
          응답은 대상 앱의 대화나 작업 화면에서 확인하세요.
        </p>
      )}
      {truncated && (
        <p className="hint">
          최근 내용만 표시합니다. 전체 내용은 결과 파일에서 볼 수 있습니다.
        </p>
      )}
      <pre
        ref={viewport}
        className="terminal-output"
        tabIndex={0}
        aria-label={record.name + " 실행 결과"}
        onScroll={({ currentTarget: view }) => {
          follow.current =
            view.scrollHeight - view.scrollTop - view.clientHeight < 32;
        }}
      >
        {displayedOutput(record, output) || emptyMessage}
      </pre>
      {error && (
        <div role="alert" className="notice error">
          <span>{error}</span>
          <button
            title="이 실행의 출력을 다시 불러옵니다."
            type="button"
            onClick={retry}
          >
            다시 불러오기
          </button>
        </div>
      )}
      {path && <ExecutionFile id={record.id} name={record.name} path={path} />}
    </section>
  );
}

// 문구 · 출력 조회 상태 안내
function outputPlaceholder(
  loading: boolean,
  failed: boolean,
  finished: boolean,
) {
  if (loading) return "결과를 불러오는 중…";
  if (failed) return "결과를 확인할 수 없습니다.";
  return finished ? "저장된 결과가 없습니다." : "결과를 기다리는 중…";
}

// UI · 종료 시각과 이력 삭제
function ExecutionFooter({ record }: { record: ExecutionRecord }) {
  if (!record.ended_at) return null;
  return (
    <footer className="execution-footer">
      <div className="hint">
        {record.status === "canceled" ? "기록 시간" : "종료 시간"}{" "}
        <time dateTime={record.ended_at}>{formatTime(record.ended_at)}</time>
        {record.exit_code !== null && record.exit_code !== 0 && (
          <span> · 오류 번호 {record.exit_code}</span>
        )}
      </div>
      <div className="actions">
        {record.can_retry && <RetryExecutionButton record={record} />}
        <ConfirmButton
          label="삭제"
          dialogTitle="실행 기록을 삭제할까요?"
          confirmLabel="기록 삭제"
          ariaLabel={record.name + " 실행 기록 삭제"}
          name={record.name}
          description="실행 기록과 저장된 결과 파일을 함께 삭제합니다."
          onConfirm={() => useAppStore.getState().deleteExecution(record.id)}
        />
      </div>
    </footer>
  );
}

function RetryExecutionButton({ record }: { record: ExecutionRecord }) {
  return (
    <ConfirmButton
      label="다시 실행"
      dialogTitle="이 작업을 다시 실행할까요?"
      ariaLabel={record.name + " 다시 실행"}
      name={record.name}
      description={
        record.participants?.length
          ? "저장된 요청으로 새 작업 계획을 만들고 실행합니다."
          : "저장된 요청으로 작업을 지금 실행합니다."
      }
      destructive={false}
      onConfirm={() => useAppStore.getState().retryExecution(record.id)}
    />
  );
}
