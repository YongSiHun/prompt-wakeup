import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { GuidedButton } from "./guided_button";

const DismissContext = createContext<() => void>(() => {});

// UI · 대화상자 닫기 요청
export function ModalCancelButton({
  help = "이 창을 닫고 이전 화면으로 돌아갑니다.",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { help?: string }) {
  const dismiss = useContext(DismissContext);
  return (
    <GuidedButton {...props} type="button" onClick={dismiss} help={help} />
  );
}

// UI · 대화상자 외부 클릭 판별
function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const { left, right, top, bottom } =
    event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < left ||
    event.clientX > right ||
    event.clientY < top ||
    event.clientY > bottom
  );
}

// UI · 모달과 키보드 초점 관리
export function Modal({
  title,
  onClose,
  children,
  dismissDisabled = false,
  confirmDismiss = false,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  dismissDisabled?: boolean;
  confirmDismiss?: boolean;
  wide?: boolean;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const [confirming, setConfirming] = useState(false);

  // UI · 닫기 또는 변경 취소 확인
  function requestDismiss() {
    if (dismissDisabled) return;
    if (confirmDismiss) setConfirming(true);
    else onClose();
  }

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    element
      .querySelector<HTMLElement>("[data-autofocus]")
      ?.focus({ preventScroll: true });
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <>
      <dialog
        ref={dialog}
        className={wide ? "modal modal-wide" : "modal"}
        aria-labelledby={titleId}
        onCancel={(event) => {
          event.preventDefault();
          event.stopPropagation();
          requestDismiss();
        }}
        onPointerDown={(event) => {
          pressedBackdrop.current = isBackdrop(event);
        }}
        onClick={(event) => {
          if (pressedBackdrop.current && isBackdrop(event)) requestDismiss();
          pressedBackdrop.current = false;
        }}
      >
        <header className="modal-heading">
          <h2 id={titleId}>{title}</h2>
          <GuidedButton
            help="대화상자를 닫습니다. 편집한 내용이 있으면 버리기 전에 확인합니다."
            type="button"
            className="icon-button"
            aria-label="닫기"
            disabled={dismissDisabled}
            onClick={requestDismiss}
          >
            ×
          </GuidedButton>
        </header>
        <DismissContext.Provider value={requestDismiss}>
          {children}
        </DismissContext.Provider>
      </dialog>
      {confirming && (
        <Modal
          title="변경 내용을 버릴까요?"
          onClose={() => setConfirming(false)}
        >
          <p className="modal-message">닫으면 작성 중인 내용이 사라집니다.</p>
          <footer className="modal-actions">
            <ModalCancelButton
              data-autofocus
              help="작성 중인 내용을 유지하고 편집 화면으로 돌아갑니다."
            >
              계속 작성
            </ModalCancelButton>
            <GuidedButton
              help="작성한 변경 내용을 버리고 대화상자를 닫습니다."
              type="button"
              className="danger"
              disabled={dismissDisabled}
              onClick={onClose}
            >
              저장하지 않고 닫기
            </GuidedButton>
          </footer>
        </Modal>
      )}
    </>,
    document.body,
  );
}
