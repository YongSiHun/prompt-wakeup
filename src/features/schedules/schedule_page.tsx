import { GuidedButton } from "../../components/guided_button";
import { useCallback, useId, useMemo, useState } from "react";
import { EmptyState } from "../../components/empty_state";
import { Modal, ModalCancelButton } from "../../components/modal";
import { StatusBadge } from "../../components/status_badge";
import { useResource } from "../../hooks/use_resource";
import { formatTime } from "../../lib/time";
import { tasks } from "../../services/tasks";
import { useAppStore } from "../../stores/app_store";
import type { ScheduleSummary } from "../../types";
import { agentName } from "../ai_clis/cli_service";
import { ScheduleCard } from "./schedule_card";
import { ScheduleForm } from "./schedule_form";

// 정렬 · 예약 시각 비교
function byTime(a: ScheduleSummary, b: ScheduleSummary) {
  return Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at);
}

// UI · 예정된 예약과 지난 예약
export function SchedulePage() {
  const schedules = useAppStore((state) => state.data!.schedules);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const { upcoming, past } = useMemo(
    () => ({
      upcoming: schedules
        .filter((item) => item.status === "pending")
        .sort(byTime),
      past: schedules
        .filter(
          (item) => item.status === "canceled" || item.status === "missed",
        )
        .sort((a, b) => byTime(b, a)),
    }),
    [schedules],
  );

  return (
    <section className="page">
      <header className="page-heading">
        <h1 tabIndex={-1}>예약 작업</h1>
        <GuidedButton
          help="새 예약의 에이전트, 요청 내용과 실행 시간을 지정합니다."
          type="button"
          className="primary"
          onClick={() => setCreating(true)}
        >
          새 예약
        </GuidedButton>
      </header>
      <UpcomingSchedules schedules={upcoming} onEdit={setEditing} />
      {past.length > 0 && <PastSchedules schedules={past} />}
      {creating && <ScheduleForm onClose={() => setCreating(false)} />}
      {editing && (
        <ScheduleEditor
          key={editing}
          id={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

// UI · 예정된 예약 카드 목록
function UpcomingSchedules({
  schedules,
  onEdit,
}: {
  schedules: ScheduleSummary[];
  onEdit: (id: string) => void;
}) {
  if (schedules.length === 0) {
    return (
      <EmptyState icon="schedules" title="예정된 작업이 없습니다">
        <p>새 예약에서 AI에게 맡길 일과 실행할 시간을 정하세요.</p>
      </EmptyState>
    );
  }
  return (
    <div className="card-list">
      {schedules.map((schedule) => (
        <ScheduleCard key={schedule.id} schedule={schedule} onEdit={onEdit} />
      ))}
    </div>
  );
}

// UI · 취소하거나 놓친 예약 조회
function PastSchedules({ schedules }: { schedules: ScheduleSummary[] }) {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(20);
  return (
    <section className="panel past-schedules">
      <GuidedButton
        help="예약을 취소했거나 실행 시각을 놓친 작업을 펼치거나 접습니다."
        helpLabel="지난 예약 펼치기"
        type="button"
        className="disclosure"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded(!expanded)}
      >
        취소하거나 놓친 예약{" "}
        <span className="disclosure-count">{schedules.length}개</span>
      </GuidedButton>
      <div id={listId} hidden={!expanded}>
        {expanded && (
          <>
            <ul className="past-list">
              {schedules.slice(0, limit).map((schedule) => (
                <li key={schedule.id}>
                  <div>
                    <h3>{schedule.name}</h3>
                    <p className="hint">
                      {agentName(schedule)} ·{" "}
                      <time dateTime={schedule.scheduled_at}>
                        {formatTime(schedule.scheduled_at)}
                      </time>
                    </p>
                  </div>
                  <StatusBadge status={schedule.status} />
                </li>
              ))}
            </ul>
            {limit < schedules.length && (
              <GuidedButton
                help="이미 표시된 항목보다 오래된 지난 예약을 더 표시합니다."
                type="button"
                className="load-more"
                onClick={() => setLimit((value) => value + 20)}
              >
                이전 예약 더 보기
              </GuidedButton>
            )}
          </>
        )}
      </div>
    </section>
  );
}

// 조회 · 상세 예약 로드와 수정
function ScheduleEditor({ id, onClose }: { id: string; onClose: () => void }) {
  // 조회 · 수정할 예약의 상세 요청
  const load = useCallback(() => tasks.schedule(id), [id]);
  const { resource, retry } = useResource(load);

  if (resource.status === "ready")
    return <ScheduleForm schedule={resource.value} onClose={onClose} />;

  return (
    <Modal title="예약 수정" onClose={onClose}>
      <div className="modal-message">
        {resource.status === "loading" ? (
          <p role="status">예약을 불러오는 중…</p>
        ) : (
          <p role="alert" className="notice error">
            {resource.message}
          </p>
        )}
      </div>
      <footer className="modal-actions">
        <ModalCancelButton>돌아가기</ModalCancelButton>
        {resource.status === "error" && (
          <GuidedButton
            help="편집할 예약의 상세 정보를 다시 읽습니다."
            type="button"
            onClick={retry}
          >
            다시 불러오기
          </GuidedButton>
        )}
      </footer>
    </Modal>
  );
}
