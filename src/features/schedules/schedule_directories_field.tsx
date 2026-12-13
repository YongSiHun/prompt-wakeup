import { DirectoryField } from "../../components/directory_field";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";

export function ScheduleDirectoriesField({
  directory,
  additional,
  error,
  onDirectory,
  onAdditional,
}: {
  directory: string;
  additional: string[];
  error?: string;
  onDirectory: (directory: string) => void;
  onAdditional: (paths: string[]) => void;
}) {
  const { busy, error: pickerError, run } = useOperation();
  const folders = additional.filter((folder) => folder !== directory);

  function choose() {
    void run(async () => {
      const selected = await tasks.chooseDirectories();
      if (!selected?.length) return;
      onAdditional(
        [...new Set([...folders, ...selected])].filter(
          (folder) => folder !== directory,
        ),
      );
    });
  }

  return (
    <div className="schedule-directories">
      <DirectoryField
        label="작업 폴더"
        help="에이전트가 접근할 수 있는 폴더를 지정해주세요"
        hint="에이전트가 이 기본 폴더에서 작업을 시작합니다."
        name="directory"
        required
        validationError={error}
        value={directory}
        onChange={onDirectory}
      />
      {folders.length > 0 && (
        <ul aria-label="추가 작업 폴더">
          {folders.map((folder) => (
            <li key={folder}>
              <code>{folder}</code>
              <button
                type="button"
                aria-label={folder + " 제거"}
                onClick={() =>
                  onAdditional(folders.filter((path) => path !== folder))
                }
              >
                제거
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={choose} disabled={busy}>
        + 추가 작업 폴더
      </button>
      {pickerError && (
        <p className="field-error" role="alert">
          {pickerError}
        </p>
      )}
    </div>
  );
}
