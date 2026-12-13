import { useCallback, useRef, useState } from "react";
import { errorMessage } from "../lib/errors";

// 작업 · 진행 상태와 오류 관리
export function useOperation() {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 작업 · 중복 호출 방지와 오류 표시
  const run = useCallback(async (operation: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);

  return {
    busy,
    error,
    run,
    // 오류 · 이전 작업 오류 초기화
    clearError: () => setError(null),
  };
}
