import { GuidedButton } from "../../components/guided_button";
import { memo } from "react";
import { ConfirmButton } from "../../components/confirm_button";
import { StatusBadge } from "../../components/status_badge";
import { useNow } from "../../hooks/use_now";
import { formatTime, remaining } from "../../lib/time";
import { useAppStore } from "../../stores/app_store";
import type { ScheduleSummary } from "../../types";
import { agentName } from "../ai_clis/cli_service";

type CardProps = {
  schedule: ScheduleSummary;
  onEdit: (id: string) => void;
};

// UI · 예정된 예약 정보와 동작
export const ScheduleCard = memo(function ScheduleCard({
  schedule,
  onEdit,
}: CardProps) {
  return (
    <article className="schedule-card">
      <div className="item-title">
        <h2>{schedule.name}</h2>
        <StatusBadge status={schedule.status} />
      </div>
      <div className="schedule-meta">
        <span className="cli-tag">{agentName(schedule)}</span>
        {"working_directory" in schedule && (
          <code title={schedule.working_directory}>
            {schedule.working_directory}
          </code>
        )}
      </div>
      <div className="card-bottom">
        <div className="schedule-clock">
          <time dateTime={schedule.scheduled_at}>
            {formatTime(schedule.scheduled_at)}
          </time>
          <Countdown timestamp={Date.parse(schedule.scheduled_at)} />
        </div>
        <ScheduleActions schedule={schedule} onEdit={onEdit} />
      </div>
    </article>
  );
});

// 시각 · 예약까지 남은 시간 표시
function Countdown({ timestamp }: { timestamp: number }) {
  const text = useNow((now) => remaining(timestamp, now));
  return <span className="countdown">{text}</span>;
}

// UI · 예약 수정, 취소 및 즉시 실행
function ScheduleActions({ schedule, onEdit }: CardProps) {
  const changeSchedule = useAppStore.getState().changeSchedule;
  return (
    <div className="actions">
      <GuidedButton
        help="이 예약의 에이전트, 요청 내용이나 시각을 바꿉니다."
        type="button"
        aria-label={schedule.name + " 예약 수정"}
        onClick={() => onEdit(schedule.id)}
      >
        수정
      </GuidedButton>
      <ConfirmButton
        label="예약 취소"
        ariaLabel={schedule.name + " 예약 취소"}
        dialogTitle="예약을 취소할까요?"
        cancelLabel="예약 유지"
        name={schedule.name}
        description="취소한 예약은 목록 아래에서 다시 볼 수 있습니다."
        onConfirm={() => changeSchedule(schedule.id, "cancel")}
      />
      <ConfirmButton
        label="지금 실행"
        ariaLabel={schedule.name + " 지금 실행"}
        dialogTitle="이 작업을 지금 실행할까요?"
        cancelLabel="돌아가기"
        name={schedule.name}
        description="이 작업을 지금 한 번만 실행합니다."
        destructive={false}
        onConfirm={() => changeSchedule(schedule.id, "run")}
      />
    </div>
  );
}
