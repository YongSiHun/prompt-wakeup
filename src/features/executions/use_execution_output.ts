import { useEffect, useState } from "react";
import { desktop } from "../../data/desktop";
import type { ExecutionRecord } from "../../types";

// I/O: 출력 조회·갱신.
export function useExecutionOutput(record: ExecutionRecord) {
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setOutput("");
    setError(null);
  }, [record.id]);
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    // 상태: 유효한 출력 반영.
    function publish(text: string | null, failure: string | null) {
      if (disposed) return;
      if (text !== null) setOutput(text);
      setError(failure);
    }
    // IPC: 최신 조회 반영.
    async function refresh() {
      try {
        const text = await desktop.readOutput(record.id);
        publish(text || "", null);
      } catch (cause) {
        publish(null, String(cause));
      } finally {
        if (!disposed && !record.ended_at)
          timer = setTimeout(() => void refresh(), 1000);
      }
    }
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [record.id, record.ended_at]);
  return { output, error };
}
