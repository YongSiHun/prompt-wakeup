import { GuidedButton } from "./guided_button";
import { useId } from "react";
import { useOperation } from "../hooks/use_operation";
import { tasks } from "../services/tasks";

// UI · 폴더 직접 입력 및 선택
export function DirectoryField({
  label,
  value,
  onChange,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (path: string) => void;
  required?: boolean;
}) {
  const id = useId();
  const { busy, error, run, clearError } = useOperation();

  // I/O · 폴더 선택 결과 반영
  function choose() {
    return run(async () => {
      const path = await tasks.chooseDirectory();
      if (typeof path === "string") onChange(path);
    });
  }

  return (
    <div className="path-field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <input
          id={id}
          required={required}
          readOnly={busy}
          value={value}
          title={value}
          spellCheck={false}
          aria-describedby={error ? id + "-error" : undefined}
          onChange={(event) => {
            clearError();
            onChange(event.target.value);
          }}
        />
        <GuidedButton
          help="파일 탐색 창에서 작업을 실행할 폴더를 고릅니다."
          type="button"
          disabled={busy}
          onClick={() => void choose()}
        >
          폴더 선택
        </GuidedButton>
      </div>
      {error && (
        <p id={id + "-error"} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
