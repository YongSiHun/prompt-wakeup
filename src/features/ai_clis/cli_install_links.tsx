import { useOperation } from "../../hooks/use_operation";
import { tasks } from "../../services/tasks";
import type { CliKind, SetupPage } from "../../types";

export function CliInstallLinks({ kind }: { kind: CliKind }) {
  const { busy, error, run } = useOperation();
  const open = (page: SetupPage) => void run(() => tasks.openSetupPage(page));

  return (
    <>
      <div className="actions">
        <button
          title="CLI 배포사의 공식 설치 안내를 브라우저에서 엽니다."
          type="button"
          disabled={busy}
          onClick={() => open(`${kind}_cli`)}
        >
          공식 CLI 설치 안내
        </button>
        <button
          title="앱에서 CLI를 설치할 때 필요한 Node.js의 공식 다운로드 페이지를 엽니다."
          type="button"
          disabled={busy}
          onClick={() => open("node_js")}
        >
          Node.js 설치
        </button>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
