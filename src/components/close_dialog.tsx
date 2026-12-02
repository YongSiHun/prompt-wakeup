import { useState } from "react";
import { desktop } from "../data/desktop";
import { Modal, ModalCancelButton } from "./modal";
import { useAppStore } from "../stores/app_store";

// UI: 트레이·종료 선택.
export function CloseDialog({ onClose }: { onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  // UI: 닫기 처리.
  async function close(action: "tray" | "quit") {
    setBusy(true);
    try {
      await desktop.close(action);
      onClose();
    } catch (error) {
      useAppStore.getState().setError(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      confirmDismiss={false}
      title="앱 닫기"
      dismissDisabled={busy}
      onClose={onClose}
    >
      <p className="hint">
        트레이로 보내면 예약한 시각에 작업을 실행합니다. 앱을 완전히 종료하면
        예약 실행도 멈춥니다.
      </p>
      <footer>
        <ModalCancelButton disabled={busy}>취소</ModalCancelButton>
        <button
          className="danger"
          disabled={busy}
          onClick={() => void close("quit")}
        >
          완전히 종료
        </button>
        <button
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
