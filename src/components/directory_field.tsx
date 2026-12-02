import { useId } from "react";
import { desktop } from "../data/desktop";
import { useAppStore } from "../stores/app_store";
// UI: 작업 폴더 입력.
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
  async function choose() {
    try {
      const path = await desktop.chooseDirectory();
      if (typeof path === "string") onChange(path);
    } catch (error) {
      useAppStore.getState().setError(String(error));
    }
  }
  return (
    <div className="path-field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <input
          id={id}
          required={required}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" onClick={() => void choose()}>
          폴더 선택
        </button>
      </div>
    </div>
  );
}
