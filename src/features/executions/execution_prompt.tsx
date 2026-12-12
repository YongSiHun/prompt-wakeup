import { useCallback, useId, useState } from "react";
import { useResource } from "../../hooks/use_resource";
import { tasks } from "../../services/tasks";

// UI · 프롬프트 펼침 상태
export function ExecutionPrompt({ id, name }: { id: string; name: string }) {
  const contentId = useId();
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="execution-prompt">
      <button
        type="button"
        className="disclosure"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded(!expanded)}
      >
        프롬프트 {expanded ? "접기" : "보기"}
      </button>
      <div id={contentId} hidden={!expanded}>
        {expanded && <PromptContent id={id} name={name} />}
      </div>
    </section>
  );
}

// 조회 · 실행 당시 프롬프트 표시
function PromptContent({ id, name }: { id: string; name: string }) {
  // 조회 · 선택한 이력의 프롬프트 요청
  const load = useCallback(() => tasks.executionPrompt(id), [id]);
  const { resource, retry } = useResource(load);

  if (resource.status === "loading")
    return (
      <p className="hint" role="status">
        프롬프트를 불러오는 중…
      </p>
    );
  if (resource.status === "error") {
    return (
      <div className="notice error" role="alert">
        <span>{resource.message}</span>
        <button type="button" onClick={retry}>
          다시 불러오기
        </button>
      </div>
    );
  }
  const prompt = resource.value;
  if (prompt.source === "unavailable")
    return <p className="hint">저장된 프롬프트가 없습니다.</p>;

  return (
    <>
      {prompt.source === "schedule" && (
        <p className="hint">
          이 이력에는 실행 당시 원문이 없어 현재 예약의 프롬프트를 표시합니다.
        </p>
      )}
      <pre tabIndex={0} aria-label={name + " 프롬프트"}>
        {prompt.text}
      </pre>
    </>
  );
}
