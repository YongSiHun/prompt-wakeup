import type { ReactNode } from "react";

// UI · 목록의 빈 상태
export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: "schedules" | "executions";
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-mark" aria-hidden="true">
        <span className={"nav-icon " + icon} />
      </span>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
