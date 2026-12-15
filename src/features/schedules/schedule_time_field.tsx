import { useId, type ComponentProps } from "react";

const clockFields = [
  { label: "시", unit: "시간", pattern: "([01]?[0-9]|2[0-3])", seconds: 3600 },
  { label: "분", unit: "분", pattern: "[0-5]?[0-9]", seconds: 60 },
  { label: "초", unit: "초", pattern: "[0-5]?[0-9]", seconds: 1 },
];

const stepButtons = [
  { direction: -1, symbol: "−", action: "앞당기기" },
  { direction: 1, symbol: "+", action: "늦추기" },
] as const;

// UI · 실행 날짜와 시분초 입력
export function ScheduleTimeField({
  value,
  onChange,
  ...attributes
}: {
  value: string;
  onChange: (value: string) => void;
} & Pick<
  ComponentProps<"fieldset">,
  "name" | "aria-invalid" | "aria-describedby"
>) {
  const [date, time = ""] = value.split("T");
  const parts = time.split(":");
  const midnight = Date.parse(date + "T00:00:00Z");
  const clockValue =
    date +
    "T" +
    clockFields
      .map((_, index) => (parts[index] ?? "").padStart(2, "0"))
      .join(":");
  const clock = new Date(clockValue + "Z");
  const timestamp = clock.getTime();
  const canStepClock =
    Boolean(parts[0] && parts[1]) &&
    Number.isFinite(timestamp) &&
    clock.toISOString().slice(0, 19) === clockValue;

  // 입력 · 시분초 필드 갱신
  function updateTime(index: number, part: string) {
    if (!/^\d{0,2}$/.test(part)) return;
    const next = [...parts];
    next[index] = part;
    onChange(date + "T" + next.join(":"));
  }

  // 입력 · 달력에 표시된 날짜와 시각 기준으로 증감
  function stepTime(start: number, seconds: number, dateOnly = false) {
    const next = new Date(start + seconds * 1000);
    const year = next.getUTCFullYear();
    if (year >= 1 && year <= 9999) {
      const formatted = next.toISOString();
      onChange(
        dateOnly ? formatted.slice(0, 11) + time : formatted.slice(0, 19),
      );
    }
  }

  return (
    <fieldset {...attributes} className="schedule-time">
      <legend>실행 날짜와 시간</legend>
      <div className="time-fields">
        <TimeStepInput
          label="날짜"
          unit="일"
          canStep={Number.isFinite(midnight)}
          onStep={(direction) => stepTime(midnight, direction * 86_400, true)}
          type="date"
          required
          value={date}
          onChange={(event) => onChange(event.target.value + "T" + time)}
        />
        <div className="clock-fields">
          {clockFields.map(({ label, unit, pattern, seconds }, index) => (
            <TimeStepInput
              key={label}
              label={label}
              unit={unit}
              canStep={canStepClock}
              onStep={(direction) => stepTime(timestamp, direction * seconds)}
              type="text"
              inputMode="numeric"
              required={index < 2}
              placeholder={index === 2 ? "00" : undefined}
              maxLength={2}
              pattern={pattern}
              value={parts[index] ?? ""}
              onBlur={(event) => {
                const text = event.currentTarget.value;
                if (text.length === 1) updateTime(index, text.padStart(2, "0"));
              }}
              onChange={(event) => updateTime(index, event.target.value)}
            />
          ))}
        </div>
      </div>
    </fieldset>
  );
}

// UI · 직접 입력과 단위 조절 버튼을 한 칸에 배치
function TimeStepInput({
  label,
  unit,
  canStep,
  onStep,
  ...input
}: ComponentProps<"input"> & {
  label: string;
  unit: string;
  canStep: boolean;
  onStep: (direction: -1 | 1) => void;
}) {
  const id = useId();
  return (
    <div className="time-step-field">
      <label htmlFor={id}>{label}</label>
      <div className="time-step-control">
        <input {...input} id={id} />
        {stepButtons.map(({ direction, symbol, action }) => {
          const name = "1" + unit + " " + action;
          return (
            <button
              key={direction}
              type="button"
              title={name}
              aria-label={name}
              disabled={!canStep}
              onClick={() => onStep(direction)}
            >
              {symbol}
            </button>
          );
        })}
      </div>
    </div>
  );
}
