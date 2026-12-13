import type { ReactNode } from "react";

export function AgentReadiness({
  actions,
  children,
  error,
}: {
  actions: ReactNode;
  children: ReactNode;
  error: string | null;
}) {
  return (
    <div className="readiness-check">
      <div className="readiness-content">{children}</div>
      <div className="actions readiness-actions">{actions}</div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
