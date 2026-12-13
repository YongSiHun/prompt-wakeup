import { useState } from "react";
import { version } from "../../../package.json";
import type { Page } from "../../components/app_shell";
import { Modal, ModalCancelButton } from "../../components/modal";

const skipGuideKey = "prompt-wakeup.skip-startup-guide";

const steps = [
  {
    title: "에이전트 연결",
    description:
      "설정에서 Codex CLI, Claude Code 또는 Gemini CLI를 연결하고 로그인하세요.",
    label: "설정 열기",
    page: "settings",
    imagePosition: "left",
  },
  {
    title: "작업 예약",
    description:
      "새 예약에서 CLI와 작업 폴더를 고르고, 요청 내용과 실행 시간을 정하세요.",
    label: "예약 작업 열기",
    page: "schedules",
    imagePosition: "center",
  },
  {
    title: "결과 확인",
    description: "실행 기록에서 진행 상태를 보고 결과 파일을 열 수 있습니다.",
    label: "실행 기록 열기",
    page: "executions",
    imagePosition: "right",
  },
] as const;

export function StartupGuide({ navigate }: { navigate: (page: Page) => void }) {
  const [open, setOpen] = useState(
    () => localStorage.getItem(skipGuideKey) !== version,
  );
  if (!open) return null;

  function dismissForVersion() {
    localStorage.setItem(skipGuideKey, version);
    setOpen(false);
  }

  return (
    <GuideTour
      onClose={() => setOpen(false)}
      onOptOut={dismissForVersion}
      navigate={navigate}
    />
  );
}

export function GuideTour({
  onClose,
  navigate,
  onOptOut,
}: {
  onClose: () => void;
  navigate: (page: Page) => void;
  onOptOut?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const last = index === steps.length - 1;

  return (
    <Modal title="처음 사용하기" onClose={onClose}>
      <div className="modal-message guide-tour" aria-live="polite">
        <div
          className="guide-illustration"
          aria-hidden="true"
          data-position={step.imagePosition}
        />
        <h3>{step.title}</h3>
        <p>{step.description}</p>
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate(step.page);
          }}
        >
          {step.label}
        </button>
      </div>
      <footer className="modal-actions">
        {onOptOut && (
          <button
            className="guide-opt-out"
            type="button"
            title="이 버전의 가이드 자동 표시를 끕니다."
            onClick={onOptOut}
          >
            다시 보지 않음
          </button>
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
