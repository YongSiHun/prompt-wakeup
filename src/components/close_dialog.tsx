import { GuidedButton } from "./guided_button";
import { useOperation } from "../hooks/use_operation";
import { tasks } from "../services/tasks";
import { Modal, ModalCancelButton } from "./modal";

// UI · 트레이 유지와 종료 선택
export function CloseDialog({ onClose }: { onClose: () => void }) {
  const { busy, error, run } = useOperation();

  // IPC · 선택한 닫기 동작 실행
  function close(action: "tray" | "quit") {
    return run(async () => {
      await tasks.closeApp(action);
      onClose();
    });
  }

  return (
    <Modal title="앱 닫기" dismissDisabled={busy} onClose={onClose}>
      <div className="modal-message">
        <p>
          창만 닫으면 예약한 시간에 작업을 실행합니다. 앱이 꺼진 동안에는 예약을
          건너뜁니다.
        </p>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer className="modal-actions">
        <ModalCancelButton disabled={busy} data-autofocus>
          취소
        </ModalCancelButton>
        <GuidedButton
          help="PromptWakeup을 완전히 종료합니다. 앱이 꺼져 있는 동안에는 예약을 실행할 수 없습니다."
          type="button"
          className="danger-quiet"
          disabled={busy}
          onClick={() => void close("quit")}
        >
          앱 종료
        </GuidedButton>
        <GuidedButton
          help="창을 숨기고 트레이에서 계속 실행해 예약을 기다립니다."
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void close("tray")}
        >
          창만 닫기
        </GuidedButton>
      </footer>
    </Modal>
  );
}
