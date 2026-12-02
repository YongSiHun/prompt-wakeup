import type { ReactNode } from "react";
import { useEffect } from "react";
import { useAppStore } from "../stores/app_store";
export const pages = {
  schedules: { label: "예약 작업" },
  executions: { label: "실행 이력" },
  settings: { label: "설정" },
};
export type Page = keyof typeof pages;
// 검증: 화면 ID.
export function isPage(value: string): value is Page {
  return Object.hasOwn(pages, value);
}
// UI: 탐색·테마·알림.
export function AppShell({
  page,
  navigate,
  children,
}: {
  page: Page;
  navigate: (page: Page) => void;
  children: ReactNode;
}) {
  const theme = useAppStore((state) => state.data?.settings.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme ?? "system";
  }, [theme]);
  return (
    <div className="shell">
      <aside>
        <nav aria-label="주 메뉴">
          {Object.entries(pages).map(([id, entry]) => (
            <button
              key={id}
              aria-current={page === id ? "page" : undefined}
              className={page === id ? "selected" : ""}
              onClick={() => navigate(id as Page)}
            >
              {entry.label}
            </button>
          ))}
        </nav>
      </aside>
      <main>
        <Alerts />
        {children}
      </main>
    </div>
  );
}
// UI: 오류·경고.
function Alerts() {
  const error = useAppStore((state) => state.error);
  const warnings = useAppStore((state) => state.data?.warnings);
  const setError = useAppStore((state) => state.setError);
  return (
    <>
      {error && (
        <div role="alert" className="error">
          {error}
          <button onClick={() => setError(null)}>닫기</button>
        </div>
      )}
      {warnings?.map((warning) => (
        <p key={warning} className="error">
          {warning}
        </p>
      ))}
    </>
  );
}
