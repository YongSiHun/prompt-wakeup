import { useEffect, useState } from "react";
import { errorMessage } from "../../lib/errors";
import { tasks } from "../../services/tasks";
import type { ExecutionRecord, OutputPreview } from "../../types";

const POLL_INTERVAL = 1000;
const RETRY_INTERVAL = 5000;

const initialPreview = {
  output: "",
  path: null,
  truncated: false,
  error: null,
  loading: true,
};

interface Preview {
  output: string;
  path: string | null;
  truncated: boolean;
  error: string | null;
  loading: boolean;
}

// 상태 · 변경된 출력 미리보기만 반영
function applyPreview(previous: Preview, response: OutputPreview): Preview {
  const { path, truncated, text } = response;
  const output = text ?? previous.output;
  if (
    !previous.loading &&
    !previous.error &&
    path === previous.path &&
    output === previous.output &&
    truncated === previous.truncated
  )
    return previous;
  return {
    output,
    path,
    truncated,
    error: null,
    loading: false,
  };
}

// 조회 · 실행 중 출력 변경 감시
export function useExecutionOutput({ id, ended_at: endedAt }: ExecutionRecord) {
  const [state, setState] = useState<{ id: string; preview: Preview }>();
  const [attempt, setAttempt] = useState(0);
  const preview = state?.id === id ? state.preview : initialPreview;

  useEffect(() => {
    let disposed = false;
    let reading = false;
    let revision: string | null = null;
    let interval = POLL_INTERVAL;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // 상태 · 현재 이력의 출력 갱신
    function update(change: (previous: Preview) => Preview) {
      if (disposed) return;
      setState((current) => {
        const previous = current?.id === id ? current.preview : initialPreview;
        const next = change(previous);
        return next === previous ? current : { id, preview: next };
      });
    }

    // IPC · 출력 변경 여부와 내용 조회
    async function read() {
      if (disposed || reading) return;
      reading = true;
      try {
        const response = await tasks.executionOutput(id, revision);
        revision = response.revision;
        interval = POLL_INTERVAL;
        update((current) => applyPreview(current, response));
      } catch (cause) {
        interval = RETRY_INTERVAL;
        const error = errorMessage(cause);
        update((current) =>
          current.error === error
            ? current
            : { ...current, error, loading: false },
        );
      } finally {
        reading = false;
        scheduleRead();
      }
    }

    // 조회 · 다음 출력 확인 예약
    function scheduleRead() {
      if (disposed || endedAt || document.hidden) return;
      timer = setTimeout(() => void read(), interval);
    }

    // UI · 창 가시성에 따라 출력 조회
    function visibilityChanged() {
      clearTimeout(timer);
      if (!document.hidden) void read();
    }

    // 종료 결과가 도착하면 마지막 출력을 새로 읽는다.
    if (endedAt) void read();
    else {
      document.addEventListener("visibilitychange", visibilityChanged);
      visibilityChanged();
    }

    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [id, endedAt, attempt]);

  return {
    ...preview,
    // 조회 · 실패한 출력 읽기 재시도
    retry: () => setAttempt((count) => count + 1),
  };
}
