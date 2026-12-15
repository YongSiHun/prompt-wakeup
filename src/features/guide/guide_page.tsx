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
        title="스킬·MCP 사용 조건"
        action="설정으로 이동"
        onNavigate={() => navigate("settings")}
      >
        <p>
          <strong>설정 → CLI 에이전트 → 스킬·MCP</strong>에서 에이전트별로
          파일을 등록하세요.
        </p>
        <ul>
          <li>
            <strong>스킬 파일</strong>은 UTF-8 Markdown(<code>.md</code>,{" "}
            <code>.markdown</code>)을 사용하세요. 실행할 때 원본을 읽어 해당
            에이전트의 요청에 첨부합니다.
          </li>
          <li>
            <strong>MCP 설정 파일</strong>은 <code>mcpServers</code>가 들어 있는
            UTF-8 JSON을 선택하세요. Codex에서 MCP를 사용하려면 CLI 0.134.0
            이상이 필요합니다. Codex는 <code>[mcp_servers]</code>가 들어 있는
            TOML도 읽으며 stdio와 Streamable HTTP 서버를 지원합니다. 같은
            에이전트에 등록하는 여러 MCP 파일에는 서로 다른 서버 이름을
            사용하세요.
          </li>
          <li>
            <strong>등록 한도</strong>는 에이전트당 스킬 파일 합계 1 MB, MCP
            설정 파일 합계 1 MB입니다. 두 목록의 파일 경로 합계는 32 KiB까지
            저장할 수 있습니다.
          </li>
          <li>
            <strong>설정 변경</strong>은 다음 실행부터 적용됩니다. 파일을
            옮겼다면 이전 경로를 목록에서 제거하고 새 경로를 등록하세요.
            오케스트레이션에서는 등록한 MCP를 작업 실행 단계에 적용합니다.
          </li>
          <li>
            <strong>직접 연결한 CLI</strong>에는 MCP 설정 파일 옵션과{" "}
            <code>{"{mcp_config}"}</code>를 실행 인수에 각각 한 줄로 입력하세요.
            스크립트에서는 <code>PROMPT_WAKEUP_MCP_CONFIG</code>로 파일 경로를
            읽을 수 있습니다. 실행 인수를 바꿨다면 대기 중인 예약도 다시
            저장하세요.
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
                날짜와 시간을 직접 입력하거나 각 칸의 <strong>−</strong>,{" "}
                <strong>+</strong>로 조절하고 <strong>예약 저장</strong>을
                누르세요.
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
        title="데스크톱 앱에서 진행한 작업 이어서 하기"
        action="후속 작업 예약"
        onNavigate={() => navigate("schedules")}
      >
        <ol>
          <li>
            데스크톱 앱을 열고 이어갈 채팅의 딥링크를 복사하세요. Codex에서는
            채팅 메뉴의 <strong>딥 링크 복사</strong>를 선택하세요.
          </li>
          <li>
            <strong>예약 작업 → 새 예약</strong>에서 이어서 작업할 AI 에이전트와
            기존 작업 폴더를 선택하세요.
          </li>
          <li>
            <strong>요청 내용</strong>에 지금까지 한 일과 이어서 할 일을
            적으세요. 복사한 링크가 있다면 원본 채팅을 다시 열 수 있도록 함께
            붙여 넣으세요.
          </li>
        </ol>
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
  example?: ReactNode;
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
