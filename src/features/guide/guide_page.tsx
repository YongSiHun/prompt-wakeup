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
    <section className="page">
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
      <p className="guide-intro">
        Codex CLI에 프로젝트 테스트를 맡기는 예시로 첫 예약을 만들어 보세요.
        Claude Code와 Gemini CLI도 같은 순서로 예약할 수 있습니다.
      </p>
      <GuideSection
        title="CLI 연결하고 로그인하기"
        action="설정 열기"
        onNavigate={() => navigate("settings")}
        example={<ConnectionExample />}
      >
        <ol>
          <li>
            <strong>설정 → 원터치 설정</strong>에서 사용할 CLI를 고르고{" "}
            <strong>기본 에이전트로 설정</strong>을 누르세요. 설치된 CLI를 먼저
            찾고, 설치가 필요하면 Node.js LTS를 준비하라는 안내가 나옵니다.
          </li>
          <li>
            이미 설치한 CLI가 목록에 없으면 <strong>CLI 에이전트</strong>에서{" "}
            <strong>다시 찾기</strong>를 누르세요. 실행 파일의 위치를 알면{" "}
            <strong>직접 연결</strong>로 선택할 수 있습니다.
          </li>
          <li>
            로그인 안내가 나오면 <strong>로그인 창 열기</strong>에서 계정에
            로그인하세요. PromptWakeup으로 돌아와{" "}
            <strong>준비 다시 확인</strong>을 누르세요.
          </li>
        </ol>
      </GuideSection>
      <GuideSection
        title="작업 폴더와 실행 시간 정하기"
        action="예약 작업 열기"
        onNavigate={() => navigate("schedules")}
        example={<ReservationExample />}
      >
        <ol>
          <li>
            <strong>예약 작업 → 새 예약</strong>에서 알아보기 쉬운{" "}
            <strong>작업 이름</strong>을 입력하고, 연결한{" "}
            <strong>AI 에이전트</strong>를 선택하세요.
          </li>
          <li>
            <strong>폴더 선택</strong>에서 프롬프트로 수정하거나 실행할 파일이
            들어 있는 폴더를 고르세요. Codex CLI를 쓸 때는 Git으로 관리하는
            프로젝트 폴더나 그 안의 폴더를 선택하세요.
          </li>
          <li>
            <strong>요청 내용</strong>에는 실행할 일과 확인할 결과를 구체적으로
            적으세요. 기기에 표시되는 시간 기준으로 날짜와 시·분·초를 지정하고{" "}
            <strong>예약 저장</strong>을 누르세요.
          </li>
        </ol>
        <p className="notice warning setup-warning">
          예약 시간에 기기가 켜져 있고 절전 상태가 아니어야 합니다. 창을 닫을 때{" "}
          <strong>창만 닫기</strong>를 누르면 PromptWakeup이 계속 실행됩니다.
        </p>
      </GuideSection>
      <GuideSection
        title="실행 상태와 결과 확인하기"
        action="실행 기록 열기"
        onNavigate={() => navigate("executions")}
        example={<ExecutionExample />}
      >
        <ol>
          <li>
            예약을 바로 확인하려면 예약 카드의 <strong>지금 실행</strong>을
            누르세요. 이 작업을 즉시 한 번 실행합니다.
          </li>
          <li>
            <strong>실행 기록</strong>에서 작업의 상태를 확인하고 접힌 기록은{" "}
            <strong>자세히 보기</strong>로 펼치세요.{" "}
            <strong>요청 내용 보기</strong>에서 실행한 프롬프트를 확인할 수
            있습니다.
          </li>
          <li>
            실패했다면 <strong>실행 결과</strong>에서 오류 메시지를 확인하세요.{" "}
            <strong>파일 열기</strong>로 전체 출력을 볼 수 있습니다.
          </li>
        </ol>
        <p className="hint">
          전원이 꺼져 있거나 절전 중에 시각이 지나면 <strong>예약 작업</strong>{" "}
          아래의 <strong>취소하거나 놓친 예약</strong>에 표시됩니다.
        </p>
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
