import { useId } from "react";
import { useOperation } from "../hooks/use_operation";
import { tasks } from "../services/tasks";
import { HelpTip } from "./guided_button";

// UI · 폴더 직접 입력 및 선택
export function DirectoryField({
  label,
  name,
  hint,
  help,
  validationError,
  value,
  onChange,
  required = false,
}: {
  label: string;
  name?: string;
  hint?: string;
  help?: string;
  validationError?: string;
  value: string;
  onChange: (path: string) => void;
  required?: boolean;
}) {
  const id = useId();
  const { busy, error, run, clearError } = useOperation();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const message = validationError ?? error;
  const describedBy = [hint && hintId, message && errorId]
    .filter(Boolean)
    .join(" ");

  // I/O · 폴더 선택 결과 반영
  function choose() {
    return run(async () => {
      const path = await tasks.chooseDirectory();
      if (typeof path === "string") onChange(path);
    });
  }

  return (
    <div className="path-field">
      <div className="path-field-heading">
        <div className="field-label-row">
          <label htmlFor={id}>{label}</label>
          {help && <HelpTip label={label} text={help} />}
        </div>
        {hint && (
          <p id={hintId} className="hint">
            {hint}
          </p>
        )}
      </div>
      <div className="field-row">
        <input
          id={id}
          name={name}
          required={required}
          aria-invalid={Boolean(message) || undefined}
          readOnly={busy}
          value={value}
          title={value}
          spellCheck={false}
          aria-describedby={describedBy || undefined}
          onChange={(event) => {
            clearError();
            onChange(event.target.value);
          }}
        />
        <button
          title="파일 탐색 창에서 작업을 실행할 폴더를 고릅니다."
          type="button"
          disabled={busy}
          onClick={() => void choose()}
        >
          폴더 선택
        </button>
      </div>
      {message && (
        <p id={errorId} className="field-error" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
