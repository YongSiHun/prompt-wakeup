import { useCallback, useMemo, useState } from "react";
import { useAppStore } from "../../stores/app_store";
import { formatTime } from "../../lib/time";
import { ScheduleCard } from "./schedule_card";
import { ScheduleForm } from "./schedule_form";
import type { Schedule } from "../../types";
type Editor = Schedule | "new" | null;
// UI: 대기 예약 화면.
export function SchedulePage() {
  const schedules = useAppStore((state) => state.data!.schedules);
  const pending = useMemo(
    () =>
      schedules
        .filter((schedule) => schedule.status === "pending")
        .sort(
          (a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at),
        ),
    [schedules],
  );
  const [editor, setEditor] = useState<Editor>(null);
  // UI: 새 예약 열기.
  const create = useCallback(() => setEditor("new"), []);
  // UI: 예약 수정 열기.
  const edit = useCallback((schedule: Schedule) => setEditor(schedule), []);
  return (
    <>
      <ScheduleList schedules={pending} onCreate={create} onEdit={edit} />
      {editor && (
        <ScheduleForm
          schedule={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}
type ListProps = {
  schedules: Schedule[];
  onCreate: () => void;
  onEdit: (schedule: Schedule) => void;
};
// UI: 예약 목록.
function ScheduleList({ schedules, onCreate, onEdit }: ListProps) {
  return (
    <>
      <div className="section-heading">
        <h2>
          예약 작업 <small>{schedules.length}</small>
        </h2>
        {schedules.length > 0 && (
          <button className="primary" onClick={onCreate}>
            새 예약
          </button>
        )}
      </div>
      {schedules.length === 0 ? (
        <EmptySchedules onCreate={onCreate} />
      ) : (
        <div className="schedule-list">
          <p className="next-time">
            다음 실행{" "}
            <time dateTime={schedules[0].scheduled_at}>
              {formatTime(schedules[0].scheduled_at)}
            </time>
          </p>
          {schedules.map((schedule) => (
            <ScheduleCard
              key={schedule.id}
              schedule={schedule}
              onEdit={onEdit}
            />
          ))}
        </div>
      )}
    </>
  );
}
// UI: 빈 예약 안내.
function EmptySchedules({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="empty">
      <span className="empty-icon">◷</span>
      <h3>예정된 작업이 없습니다</h3>
      <p>실행할 프롬프트와 시간을 정해 첫 작업을 예약하세요.</p>
      <button className="primary" onClick={onCreate}>
        첫 예약 만들기
      </button>
    </div>
  );
}
