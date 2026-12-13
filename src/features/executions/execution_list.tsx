import { GuidedButton } from "../../components/guided_button";
import { useMemo, useState } from "react";
import { EmptyState } from "../../components/empty_state";
import { useAppStore } from "../../stores/app_store";
import type { ExecutionRecord } from "../../types";
import { ExecutionTerminal } from "./execution_terminal";

// UI · 실행 이력과 더 보기
export function ExecutionList() {
  const records = useAppStore((state) => state.data!.executions);
  const hasMore = useAppStore((state) => state.data!.has_more_executions);
  const loadingOlder = useAppStore((state) => state.loadingOlderExecutions);
  const loadOlder = useAppStore((state) => state.loadOlderExecutions);

  return (
    <section className="page">
      <header className="page-heading">
        <h1 tabIndex={-1}>실행 기록</h1>
      </header>
      {records.length === 0 && (
        <EmptyState icon="executions" title="실행 기록이 없습니다">
          <p>작업을 실행하면 여기에 진행 상태와 결과가 표시됩니다.</p>
        </EmptyState>
      )}
      {records.length > 0 && <ExecutionRows records={records} />}
      {hasMore && (
        <GuidedButton
          help="현재 목록보다 오래된 실행 기록을 추가로 불러옵니다."
          helpLabel="이전 기록 더 보기"
          type="button"
          className="load-more"
          disabled={loadingOlder}
          onClick={() => void loadOlder()}
        >
          {loadingOlder ? "기록을 불러오는 중…" : "이전 기록 더 보기"}
        </GuidedButton>
      )}
    </section>
  );
}

// UI · 첫 진입 시 최신 이력 하나만 펼침
function ExecutionRows({ records }: { records: ExecutionRecord[] }) {
  const [initiallyOpen] = useState(() => records.at(-1)?.id);
  const visible = useMemo(() => [...records].reverse(), [records]);
  return (
    <div className="card-list">
      {visible.map((record) => (
        <ExecutionTerminal
          key={record.id}
          record={record}
          initiallyExpanded={record.id === initiallyOpen}
        />
      ))}
    </div>
  );
}
