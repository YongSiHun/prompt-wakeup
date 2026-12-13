import { useState, type ReactNode } from "react";
import type { Page } from "../../components/app_shell";
import {
  ConnectionExample,
  ExecutionExample,
  ReservationExample,
} from "./guide_examples";
import { GuideTour } from "./guide_tour";

export function GuidePage({ navigate }: { navigate: (page: Page) => void }) {
  const [showTour, setShowTour] = useState(false);
  return (
    <section className="page guide-page">
      <header className="page-heading">
        <h1 tabIndex={-1}>사용 가이드</h1>
        <button
          type="button"
          title="처음 사용하기 가이드를 다시 엽니다."
          onClick={() => setShowTour(true)}
        >
          단계별 가이드
        </button>
      </header>
      <GuideSection
        title="에이전트 연결"
        action="설정 열기"
        onNavigate={() => navigate("settings")}
        example={<ConnectionExample />}
      >
        <ul>
          <li>
            <strong>원터치 설정</strong>
            <ul>
              <li>
                CLI를 고르고 <strong>기본 에이전트로 설정</strong>을 누르세요.
              </li>
              <li>새 CLI를 설치하려면 Node.js LTS가 필요합니다.</li>
            </ul>
          </li>
          <li>
            <strong>설치된 CLI 연결</strong>
            <ul>
              <li>
                <strong>새로고침</strong>으로 설치 경로와 로그인 상태를
                확인하세요.
              </li>
              <li>
                <strong>직접 연결 → 직접 입력</strong>에서 다른 CLI를
                등록하세요.
              </li>
            </ul>
          </li>
          <li>
            <strong>로그인</strong>
            <ul>
              <li>
                <strong>로그인 창 열기</strong>에서 인증한 뒤{" "}
                <strong>준비 다시 확인</strong>을 누르세요.
              </li>
              <li>Gemini CLI의 개인 사용자는 API 키 인증을 선택하세요.</li>
            </ul>
          </li>
        </ul>
      </GuideSection>
      <GuideSection
        title="예약 만들기"
        action="예약 작업 열기"
        onNavigate={() => navigate("schedules")}
        example={<ReservationExample />}
      >
        <ul>
          <li>
            <strong>예약 작업 → 새 예약</strong>
            <ul>
              <li>AI 에이전트와 에이전트가 접근할 작업 폴더를 선택하세요.</li>
              <li>
                에이전트 옆 <strong>+</strong>에서 별명과 역할을 부여하여
                오케스트레이션할 수 있어요. 여러 에이전트 중 한 명을
                오케스트레이터로 지정하고, 요청 내용에서 각 워커가 맡을 일을
                별명으로 지정하세요.
              </li>
              <li>에이전트를 한 명만 선택하면 워커로 요청을 실행합니다.</li>
              <li>새 파일을 만드는 작업에는 빈 폴더를 선택해도 됩니다.</li>
            </ul>
          </li>
          <li>
            <strong>요청과 실행 시간</strong>
            <ul>
              <li>맡길 일과 원하는 결과를 적으세요.</li>
              <li>
                날짜와 시간을 지정하고 <strong>예약 저장</strong>을 누르세요.
              </li>
            </ul>
          </li>
        </ul>
        <p className="notice warning setup-warning">
          예약 시간까지 기기를 켜 두고 절전을 해제하세요. 앱을 닫을 때는{" "}
          <strong>창만 닫기</strong>를 선택하세요.
        </p>
      </GuideSection>
      <GuideSection
        title="결과 확인"
        action="실행 기록 열기"
        onNavigate={() => navigate("executions")}
        example={<ExecutionExample />}
      >
        <ul>
          <li>
            <strong>실행 기록 → 자세히 보기</strong>
            <ul>
              <li>작업 상태와 오류를 확인하세요.</li>
              <li>
                <strong>요청 내용 보기</strong>에서 프롬프트를,{" "}
                <strong>파일 열기</strong>에서 전체 출력을 확인하세요.
              </li>
            </ul>
          </li>
          <li>
            <strong>바로 실행</strong>
            <ul>
              <li>
                예약 카드에서 <strong>지금 실행</strong>을 누르면 바로
                시작합니다.
              </li>
              <li>
                취소·실패 기록에서 <strong>다시 실행</strong>을 누르면 새 실행이
                시작됩니다.
              </li>
            </ul>
          </li>
        </ul>
      </GuideSection>
      {showTour && (
        <GuideTour onClose={() => setShowTour(false)} navigate={navigate} />
      )}
    </section>
  );
}

function GuideSection({
  title,
  action,
  onNavigate,
  example,
  children,
}: {
  title: string;
  action: string;
  onNavigate: () => void;
  example: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel guide-section">
      <div className="guide-instructions">
        <h2>{title}</h2>
        {children}
        <button type="button" onClick={onNavigate}>
          {action}
        </button>
      </div>
      {example}
    </section>
  );
}
