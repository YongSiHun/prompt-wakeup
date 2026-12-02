import { useMemo, useState } from "react";
import { useAppStore } from "../../stores/app_store";
import { ExecutionTerminal } from "./execution_terminal";

const PAGE_SIZE = 20;

// 이력은 최신순으로 나누어 표시하고, 최근 작업과 진행 중인 작업만 처음부터 펼친다.
export function ExecutionList() {
  const records = useAppStore((state) => state.data!.executions);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const visible = useMemo(
    () => records.slice(-visibleCount).reverse(),
    [records, visibleCount],
  );
  return (
    <section className="execution-list">
      <h2>실행 이력</h2>
      {records.length === 0 && (
        <div className="empty">아직 실행 이력이 없습니다.</div>
      )}
      {visible.map((record, index) => (
        <ExecutionTerminal
          key={record.id}
          record={record}
          initiallyExpanded={index === 0 || !record.ended_at}
        />
      ))}
      {records.length > visibleCount && (
        <button onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
          이전 이력 더 보기
        </button>
      )}
    </section>
  );
}
