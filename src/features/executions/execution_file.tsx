import { GuidedButton } from "../../components/guided_button";
import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";

// UI · 출력 파일 위치와 열기 버튼
export function ExecutionFile({
  id,
  name,
  path,
}: {
  id: string;
  name: string;
  path: string;
}) {
  const { busy, error, run } = useOperation();
  // I/O · 출력 파일 또는 폴더 열기
  function open(folder: boolean) {
    return run(() => tasks.openExecutionOutput(id, folder));
  }

  return (
    <div className="execution-file">
      <div className="file-location">
        <span>결과 파일</span>
        <code aria-label={name + " 결과 파일 위치"}>{path}</code>
      </div>
      <div className="actions">
        <GuidedButton
          help="CLI의 전체 출력 파일을 기본 텍스트 편집기로 엽니다."
          type="button"
          disabled={busy}
          onClick={() => void open(false)}
          aria-label={name + " 결과 파일 열기"}
        >
          파일 열기
        </GuidedButton>
        <GuidedButton
          help="CLI 출력 파일이 저장된 폴더를 엽니다."
          type="button"
          disabled={busy}
          onClick={() => void open(true)}
          aria-label={name + " 저장 폴더 열기"}
        >
          폴더 열기
        </GuidedButton>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
