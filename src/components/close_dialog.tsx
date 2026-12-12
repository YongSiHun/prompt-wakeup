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
          트레이에 두면 창을 닫아도 예약을 실행합니다. 종료하면 앱을 다시 열
          때까지 예약 실행을 중지합니다.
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
        <button
          type="button"
          className="danger-quiet"
          disabled={busy}
          onClick={() => void close("quit")}
        >
          앱 종료
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => void close("tray")}
        >
          트레이로 보내기
        </button>
      </footer>
    </Modal>
  );
}
