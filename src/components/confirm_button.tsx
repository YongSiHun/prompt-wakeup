import { GuidedButton } from "./guided_button";
import { useState } from "react";
import { useOperation } from "../hooks/use_operation";
import { Modal, ModalCancelButton } from "./modal";

// UI · 확인이 필요한 작업의 공통 버튼
export function ConfirmButton({
  name,
  description,
  label,
  dialogTitle,
  confirmLabel = label,
  cancelLabel = "취소",
  ariaLabel,
  destructive = true,
  onConfirm,
}: {
  name: string;
  description: string;
  label: string;
  dialogTitle: string;
  confirmLabel?: string;
  cancelLabel?: string;
  ariaLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run, clearError } = useOperation();

  // 작업 · 확인된 요청 실행
  function confirm() {
    return run(async () => {
      await onConfirm();
      setConfirming(false);
    });
  }

  return (
    <>
      <GuidedButton
        help={description}
        type="button"
        className={destructive ? "danger-quiet" : undefined}
        aria-label={ariaLabel}
        onClick={() => {
          clearError();
          setConfirming(true);
        }}
      >
        {label}
      </GuidedButton>
      {confirming && (
        <Modal
          title={dialogTitle}
          dismissDisabled={busy}
          onClose={() => setConfirming(false)}
        >
          <div className="modal-message">
            <p className="confirmation-name">{name}</p>
            <p>{description}</p>
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
          </div>
          <footer className="modal-actions">
            <ModalCancelButton disabled={busy} data-autofocus>
              {cancelLabel}
            </ModalCancelButton>
            <GuidedButton
              help={description}
              helpLabel={confirmLabel}
              type="button"
              className={destructive ? "danger" : "primary"}
              disabled={busy}
              onClick={() => void confirm()}
            >
              {busy ? "처리 중…" : confirmLabel}
            </GuidedButton>
          </footer>
        </Modal>
      )}
    </>
  );
}
