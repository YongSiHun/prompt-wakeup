import type { ReactNode } from "react";
import { StatusBadge } from "../../components/status_badge";

const taskName = "테스트 결과 정리";

export function ConnectionExample() {
  return (
    <GuideExample title="설정" caption="CLI 연결과 로그인 확인 예시">
      <span className="guide-preview-button guide-preview-primary">
        원터치 설정
      </span>
      <div className="guide-preview-card">
        <strong>CLI 에이전트</strong>
        <div className="item-title">
          <span>Codex CLI</span>
          <span className="badge completed">연결됨</span>
        </div>
        <p className="hint">로그인을 확인했습니다.</p>
      </div>
    </GuideExample>
  );
}

export function ReservationExample() {
  return (
    <GuideExample title="새 예약" caption="프로젝트 테스트 예약 입력 예시">
      <dl className="guide-preview-fields">
        <div>
          <dt>작업 이름</dt>
          <dd>{taskName}</dd>
        </div>
        <div>
          <dt>AI 에이전트</dt>
          <dd>
            Claude Code · 오케스트레이터
            <br />
            Codex CLI · 워커 · 테스트 담당
          </dd>
        </div>
        <div>
          <dt>작업 폴더</dt>
          <dd>
            <code>C:\projects\todo-app</code>
          </dd>
        </div>
        <div>
          <dt>요청 내용</dt>
          <dd>
            테스트 담당에게 테스트 실행을 맡기고, 실패한 항목과 원인을 정리해
            주세요.
          </dd>
        </div>
        <div>
          <dt>실행 날짜와 시간</dt>
          <dd>2027-01-15 09:00:00</dd>
        </div>
      </dl>
      <span className="guide-preview-button guide-preview-primary">
        예약 저장
      </span>
    </GuideExample>
  );
}

export function ExecutionExample() {
  return (
    <GuideExample title="실행 기록" caption="테스트 완료와 실행 결과 예시">
      <div className="guide-preview-card">
        <div className="item-title">
          <strong>{taskName}</strong>
          <StatusBadge status="completed" />
        </div>
        <span className="hint">Codex CLI</span>
        <div className="guide-preview-output">
          <strong>실행 결과</strong>
          <p>테스트 12개 통과</p>
          <p>PromptWakeup · 정상 종료</p>
        </div>
        <div className="actions">
          <span className="guide-preview-button">파일 열기</span>
          <span className="guide-preview-button">요청 내용 보기</span>
        </div>
      </div>
    </GuideExample>
  );
}

function GuideExample({
  title,
  caption,
  children,
}: {
  title: string;
  caption: string;
  children: ReactNode;
}) {
  return (
    <figure className="guide-example">
      <div className="guide-preview">
        <div className="guide-preview-header">{title}</div>
        <div className="guide-preview-body">{children}</div>
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
