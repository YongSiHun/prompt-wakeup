import { useState } from "react";
import type { Page } from "../../components/app_shell";
import { Modal, ModalCancelButton } from "../../components/modal";
import { QuickSetup } from "./quick_setup";

const skipGuideKey = "prompt-wakeup.skip-startup-guide";

const steps = [
  {
    title: "에이전트 연결",
    description: "원터치 설정을 쓰거나 설정에서 데스크톱 앱을 추가하세요.",
    label: "설정 열기",
    page: "settings",
    imagePosition: "left",
  },
  {
    title: "작업 예약",
    description: "새 예약에서 에이전트, 요청 내용, 실행 시간을 정하세요.",
    label: "예약 작업 열기",
    page: "schedules",
    imagePosition: "center",
  },
  {
    title: "결과 확인",
    description: "실행 기록에서 성공 여부와 결과를 확인하세요.",
    label: "실행 기록 열기",
    page: "executions",
    imagePosition: "right",
  },
] as const;

export function GuidePage({ navigate }: { navigate: (page: Page) => void }) {
  const [showTour, setShowTour] = useState(false);
  return (
    <section className="page">
      <header className="page-heading">
        <h1 tabIndex={-1}>사용 가이드</h1>
        <div className="actions">
          <button
            type="button"
            title="처음 사용하는 방법을 단계별로 봅니다."
            onClick={() => setShowTour(true)}
          >
            단계별 가이드
          </button>
          <QuickSetup />
        </div>
      </header>
      <div className="guide-steps">
        {steps.map((step) => (
          <section className="panel guide-step" key={step.page}>
            <GuideIllustration position={step.imagePosition} />
            <h2>{step.title}</h2>
            <p>{step.description}</p>
            <button
              type="button"
              title={step.description}
              onClick={() => navigate(step.page)}
            >
              {step.label}
            </button>
          </section>
        ))}
      </div>
      <p className="notice warning setup-warning">
        <strong>예약 시간에는 기기를 켜 두세요.</strong> 데스크톱 앱을 쓰면{" "}
        <strong>화면 잠금을 풀고</strong> 입력란을 열어 두세요.
      </p>
      {showTour && (
        <GuideTour onClose={() => setShowTour(false)} navigate={navigate} />
      )}
    </section>
  );
}

export function StartupGuide({ navigate }: { navigate: (page: Page) => void }) {
  const [open, setOpen] = useState(
    () => localStorage.getItem(skipGuideKey) !== "1",
  );
  if (!open) return null;
  return (
    <GuideTour onClose={() => setOpen(false)} navigate={navigate} startup />
  );
}

function GuideTour({
  onClose,
  navigate,
  startup = false,
}: {
  onClose: () => void;
  navigate: (page: Page) => void;
  startup?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const last = index === steps.length - 1;

  return (
    <Modal title="처음 사용하기" onClose={onClose}>
      <div className="modal-message guide-tour" aria-live="polite">
        <GuideIllustration position={step.imagePosition} />
        <h3>{step.title}</h3>
        <p>{step.description}</p>
        <div className="actions">
          <button
            type="button"
            title={step.description}
            onClick={() => {
              onClose();
              navigate(step.page);
            }}
          >
            {step.label}
          </button>
          {index === 0 && <QuickSetup />}
        </div>
      </div>
      <footer className="modal-actions guide-tour-actions">
        {startup && (
          <label className="guide-opt-out">
            <input
              type="checkbox"
              onChange={(event) => {
                if (event.target.checked)
                  localStorage.setItem(skipGuideKey, "1");
                else localStorage.removeItem(skipGuideKey);
              }}
            />
            다시 보지 않음
          </label>
        )}
        {index > 0 && (
          <button
            type="button"
            title="이전 단계를 봅니다."
            onClick={() => setIndex(index - 1)}
          >
            이전
          </button>
        )}
        {last ? (
          <ModalCancelButton className="primary" title="가이드를 마칩니다.">
            완료
          </ModalCancelButton>
        ) : (
          <button
            type="button"
            className="primary"
            title="다음 단계를 봅니다."
            data-autofocus
            onClick={() => setIndex(index + 1)}
          >
            다음
          </button>
        )}
      </footer>
    </Modal>
  );
}

function GuideIllustration({ position }: { position: string }) {
  return (
    <div
      className="guide-illustration"
      aria-hidden="true"
      data-position={position}
    />
  );
}
