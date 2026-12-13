import { useEffect, useRef, type ReactNode } from "react";
import appIcon from "../../src-tauri/icons/icon.png";
import { useAppStore } from "../stores/app_store";

const pages = {
  schedules: "예약 작업",
  executions: "실행 기록",
  settings: "설정",
  guide: "사용 가이드",
};
export type Page = keyof typeof pages;
const navigation = Object.keys(pages) as Page[];

// 탐색 · 메뉴 경로 검증
export function isPage(value: string): value is Page {
  return Object.hasOwn(pages, value);
}

// UI · 공통 메뉴, 테마 및 화면 초점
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
  const main = useRef<HTMLElement>(null);
  const previousPage = useRef(page);

  useEffect(() => {
    document.documentElement.dataset.theme = theme ?? "system";
  }, [theme]);
  useEffect(() => {
    if (previousPage.current === page) return;
    previousPage.current = page;
    const viewport = document.scrollingElement ?? document.documentElement;
    viewport.scrollTop = 0;
    const heading = main.current?.querySelector<HTMLElement>("h1");
    (heading ?? main.current)?.focus({ preventScroll: true });
  }, [page]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src={appIcon} alt="" width="34" height="34" />
          <span>PromptWakeup</span>
        </div>
        <nav aria-label="주 메뉴">
          {navigation.map((id) => (
            <button
              title={pages[id] + " 화면으로 이동"}
              type="button"
              key={id}
              aria-current={page === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <span className={"nav-icon " + id} aria-hidden="true" />
              {pages[id]}
            </button>
          ))}
        </nav>
      </aside>
      <main ref={main} className="workspace" tabIndex={-1}>
        <div className="workspace-content">
          <Alerts />
          {children}
        </div>
      </main>
    </div>
  );
}

// UI · 오류와 복구 알림
function Alerts() {
  const error = useAppStore((state) => state.error);
  const warnings = useAppStore((state) => state.data?.warnings);
  const setError = useAppStore((state) => state.setError);
  return (
    <>
      {error && (
        <div role="alert" className="notice error">
          <span>{error}</span>
          <button
            title="화면 위 오류 알림을 닫습니다."
            type="button"
            className="icon-button"
            aria-label="오류 알림 닫기"
            onClick={() => setError(null)}
          >
            ×
          </button>
        </div>
      )}
      {warnings?.map((warning) => (
        <p key={warning} className="notice warning" role="status">
          {warning}
        </p>
      ))}
    </>
  );
}
