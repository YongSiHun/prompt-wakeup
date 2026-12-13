import { useId } from "react";
import { useOperation } from "../hooks/use_operation";
import { tasks } from "../services/tasks";

// UI · 폴더 직접 입력 및 선택
export function DirectoryField({
  label,
  hint,
  value,
  onChange,
  required = false,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (path: string) => void;
  required?: boolean;
}) {
  const id = useId();
  const { busy, error, run, clearError } = useOperation();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId]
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
        <label htmlFor={id}>{label}</label>
        {hint && (
          <p id={hintId} className="hint">
            {hint}
          </p>
        )}
      </div>
      <div className="field-row">
        <input
          id={id}
          required={required}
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
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
