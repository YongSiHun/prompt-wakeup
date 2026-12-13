import { useId, type ReactNode } from "react";

export function AgentCatalog({
  title,
  scanning,
  error,
  onScan,
  onAdd,
  children,
}: {
  title: string;
  scanning: boolean;
  error: string | null;
  onScan: () => void;
  onAdd: () => void;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="panel" aria-labelledby={headingId}>
      <header className="panel-heading">
        <h2 id={headingId}>{title}</h2>
        <div className="actions">
          <button
            type="button"
            title="CLI 설치 경로와 로그인 상태를 새로고침합니다."
            aria-label={title + " 새로고침"}
            disabled={scanning}
            onClick={onScan}
          >
            {scanning ? "새로고침 중…" : "새로고침"}
          </button>
          <button
            type="button"
            title="설치된 에이전트를 직접 선택해 연결합니다."
            aria-label={title + " 직접 연결"}
            onClick={onAdd}
          >
            직접 연결
          </button>
        </div>
      </header>
      {error && (
        <p className="notice error agent-scan-error" role="alert">
          {error}
        </p>
      )}
      <div aria-busy={scanning}>{children}</div>
    </section>
  );
}

export function AgentRow({
  name,
  connected,
  path,
  detail,
  onConfigure,
  secondaryAction,
  children,
}: {
  name: string;
  connected: boolean;
  path?: string;
  detail?: string | null;
  onConfigure: () => void;
  secondaryAction?: ReactNode;
  children?: ReactNode;
}) {
  const label = path ? "설정" : "설치·연결";
  return (
    <article className="agent-row">
      <div className="agent-info">
        <div className="item-title">
          <h3>{name}</h3>
          <span className={connected ? "badge completed" : "badge"}>
            {connected ? "연결됨" : "연결 안 됨"}
          </span>
        </div>
        {path && <code title={path}>{path}</code>}
        {detail && <p className="hint">{detail}</p>}
      </div>
      <div className="actions agent-actions">
        <button
          type="button"
          aria-label={name + " " + label}
          title={path ? "연결 설정을 엽니다." : "설치 또는 연결 방법을 엽니다."}
          onClick={onConfigure}
        >
          {label}
        </button>
        {secondaryAction}
      </div>
      {children && <div className="agent-readiness">{children}</div>}
    </article>
  );
}
