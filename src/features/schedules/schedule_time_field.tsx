import type { ComponentProps } from "react";

const clockFields = [
  { label: "시", pattern: "([01]?[0-9]|2[0-3])" },
  { label: "분", pattern: "[0-5]?[0-9]" },
  { label: "초", pattern: "[0-5]?[0-9]" },
];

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

  // 입력 · 시분초 필드 갱신
  function updateTime(index: number, part: string) {
    if (!/^\d{0,2}$/.test(part)) return;
    const next = [...parts];
    next[index] = part;
    onChange(date + "T" + next.join(":"));
  }

  return (
    <fieldset {...attributes} className="schedule-time">
      <legend>실행 날짜와 시간</legend>
      <div className="time-fields">
        <label>
          날짜
          <input
            type="date"
            required
            value={date}
            onChange={(event) => onChange(event.target.value + "T" + time)}
          />
        </label>
        <div className="clock-fields">
          {clockFields.map(({ label, pattern }, index) => (
            <label key={label}>
              {label}
              <input
                type="text"
                inputMode="numeric"
                required={index < 2}
                placeholder={index === 2 ? "00" : undefined}
                maxLength={2}
                pattern={pattern}
                value={parts[index] ?? ""}
                onBlur={(event) => {
                  const text = event.currentTarget.value;
                  if (text.length === 1)
                    updateTime(index, text.padStart(2, "0"));
                }}
                onChange={(event) => updateTime(index, event.target.value)}
              />
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}
