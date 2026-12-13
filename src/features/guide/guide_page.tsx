import { GuidedButton } from "../../components/guided_button";
import type { Page } from "../../components/app_shell";
import { QuickSetup } from "./quick_setup";

export function GuidePage({ navigate }: { navigate: (page: Page) => void }) {
  return (
    <section className="page">
      <header className="page-heading">
        <h1 tabIndex={-1}>사용 가이드</h1>
        <QuickSetup />
      </header>

      <section className="panel guide-section">
        <h2>에이전트 연결하기</h2>
        <ol>
          <li>
            화면을 잠근 상태에서도 예약하려면 <strong>CLI</strong>를 선택하세요.{" "}
            <strong>원터치 설정</strong>에서 원하는 CLI를 설치하고 새 예약의
            기본값으로 지정할 수 있습니다. Node.js가 필요하다는 안내가 나오면
            원터치 창의 <strong>Node.js 설치</strong>에서 LTS 버전을 설치한 뒤
            PromptWakeup을 다시 실행하세요.
          </li>
          <li>
            <strong>설정 → CLI 에이전트</strong>에 표시된 인증 상태를
            확인하세요. Codex는 ChatGPT 계정, Claude Code는 해당 CLI를 사용할 수
            있는 Claude 계정으로 로그인할 수 있습니다. Gemini CLI는 Gemini API
            키 또는 Vertex AI 인증 안내를 따라 설정하세요.
          </li>
          <li>
            대화창에 직접 보내려면{" "}
            <strong>설정 → 데스크톱 앱 추가 → 데스크톱 앱 설치</strong>를 열어
            앱을 설치하세요. 돌아와서 목록에서 앱을 선택하고 저장한 뒤{" "}
            <strong>앱 열기</strong>로 로그인하고 사용할 빈 입력란을 준비하세요.
            ChatGPT 앱에서 Codex를 쓸 때는 Codex 화면을 열어 두세요.
          </li>
        </ol>
        <GuidedButton
          onClick={() => navigate("settings")}
          help="CLI 설치, 로그인 점검, 데스크톱 앱 연결을 변경할 수 있습니다."
        >
          설정 열기
        </GuidedButton>
      </section>

      <section className="panel guide-section">
        <h2>예약 만들고 시험하기</h2>
        <ol>
          <li>
            <strong>예약 작업 → 새 예약</strong>에서 AI 에이전트를 고르세요.
            CLI는 작업 폴더가 필요하며 Codex CLI에는 Git 프로젝트 폴더를
            선택하세요.
          </li>
          <li>
            요청 내용과 실행 시각을 입력하세요. 표시된 로그인이나 폴더 안내를
            확인하고 <strong>예약 저장</strong>을 누르세요.
          </li>
          <li>
            한 번 시험하려면 별도의 테스트 예약을 만들어{" "}
            <strong>지금 실행</strong>을 누르세요. 이 버튼은 예약 시각을
            기다리지 않고 해당 작업을 한 번 실행합니다.
          </li>
        </ol>
        <GuidedButton
          onClick={() => navigate("schedules")}
          help="새 예약을 만들거나 대기 중인 예약을 편집할 수 있습니다."
        >
          예약 작업 열기
        </GuidedButton>
      </section>

      <section className="panel guide-section">
        <h2>예약 시각과 실행 결과 확인하기</h2>
        <ul>
          <li>
            앱을 닫을 때 <strong>창만 닫기</strong>를 골라 트레이에 두세요. 예약
            시각에 PC가 절전 상태이거나 PromptWakeup이 종료돼 있으면 작업을
            건너뜁니다.
          </li>
          <li>
            데스크톱 앱은 화면 잠금을 풀고, 사용할 대화 화면의 빈 입력란을
            준비해 두세요. macOS에서는 시스템 설정의{" "}
            <strong>손쉬운 사용</strong>에서 PromptWakeup을 허용해야 합니다.
          </li>
          <li>
            <strong>실행 기록</strong>에서 성공 여부와 오류를 확인하세요. CLI
            결과는 기록에서 열 수 있고 데스크톱 앱의 응답은 대상 앱에서 확인할
            수 있습니다.
          </li>
        </ul>
        <GuidedButton
          onClick={() => navigate("executions")}
          help="실행한 요청과 상태, CLI 결과를 확인합니다."
        >
          실행 기록 열기
        </GuidedButton>
      </section>
    </section>
  );
}
