import { useCallback, useState } from "react";
import { AppShell, isPage, type Page } from "./components/app_shell";
import { CloseDialog } from "./components/close_dialog";
import { ExecutionList } from "./features/executions/execution_list";
import { SchedulePage } from "./features/schedules/schedule_page";
import { SettingsPanel } from "./features/settings/settings_panel";
import { GuidePage } from "./features/guide/guide_page";
import { StartupGuide } from "./features/guide/guide_tour";
import { useBackend } from "./hooks/use_backend";
import { useAppStore } from "./stores/app_store";

const screens = {
  schedules: SchedulePage,
  executions: ExecutionList,
  settings: SettingsPanel,
};

// UI · 화면 전환 및 닫기 대화상자
export default function App() {
  const [page, setPage] = useState<Page>("schedules");
  const [closing, setClosing] = useState(false);
  // 탐색 · 데스크톱 메뉴 경로 검증
  const navigate = useCallback((value: string) => {
    if (isPage(value)) setPage(value);
  }, []);
  // UI · 닫기 대화상자 표시
  const requestClose = useCallback(() => setClosing(true), []);
  useBackend(navigate, requestClose);
  return (
    <AppShell page={page} navigate={setPage}>
      <Screen page={page} navigate={setPage} />
      <StartupGuide navigate={setPage} />
      {closing && <CloseDialog onClose={() => setClosing(false)} />}
    </AppShell>
  );
}

// UI · 초기 조회 상태별 화면
function Screen({
  page,
  navigate,
}: {
  page: Page;
  navigate: (page: Page) => void;
}) {
  const ready = useAppStore((state) => state.data !== null);
  const error = useAppStore((state) => state.loadError);
  const refresh = useAppStore((state) => state.refresh);

  if (page === "guide") return <GuidePage navigate={navigate} />;

  if (!ready && error) {
    return (
      <div className="empty" role="alert">
        <h1 tabIndex={-1}>작업 정보를 불러오지 못했습니다</h1>
        <p>{error}</p>
        <button
          title="앱의 예약과 설정을 다시 읽어 옵니다."
          type="button"
          onClick={() => void refresh()}
        >
          다시 불러오기
        </button>
      </div>
    );
  }
  if (!ready)
    return (
      <p className="loading" role="status">
        작업 정보를 불러오는 중…
      </p>
    );
  const Content = screens[page];
  return <Content />;
}
