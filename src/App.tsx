import { CloseDialog } from "./components/close_dialog";
import { useCallback, useState } from "react";
import { AppShell, isPage, type Page } from "./components/app_shell";
import { useBackend } from "./hooks/use_backend";
import { useAppStore } from "./stores/app_store";
import { SchedulePage } from "./features/schedules/schedule_page";
import { ExecutionList } from "./features/executions/execution_list";
import { SettingsPanel } from "./features/settings/settings_panel";
const screens = {
  schedules: SchedulePage,
  executions: ExecutionList,
  settings: SettingsPanel,
};
// UI: 앱 진입.
export default function App() {
  const [page, setPage] = useState<Page>("schedules");
  // UI: 화면 이동.
  const navigate = useCallback((value: string) => {
    if (isPage(value)) setPage(value);
  }, []);
  const [closing, setClosing] = useState(false);
  // UI: 종료 선택창 열기.
  const requestClose = useCallback(() => setClosing(true), []);
  useBackend(navigate, requestClose);
  return (
    <AppShell page={page} navigate={setPage}>
      <Screen page={page} />
      {closing && <CloseDialog onClose={() => setClosing(false)} />}
    </AppShell>
  );
}
// UI: 준비된 화면 선택.
function Screen({ page }: { page: Page }) {
  const ready = useAppStore((state) => state.data !== null);
  const error = useAppStore((state) => state.loadError);
  if (!ready && error)
    return (
      <div className="empty">
        <h3>예약 정보를 불러오지 못했습니다</h3>
        <p>{error}</p>
        <button onClick={() => void useAppStore.getState().refresh()}>
          다시 불러오기
        </button>
      </div>
    );
  if (!ready) return <div className="empty">예약 정보를 불러오는 중…</div>;
  const Content = screens[page];
  return <Content />;
}
