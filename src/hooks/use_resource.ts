import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "../lib/errors";

type Resource<T> =
  | { status: "loading" }
  | { status: "ready"; value: T }
  | { status: "error"; message: string };

// 조회 · 비동기 리소스 상태 관리
export function useResource<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [resource, setResource] = useState<Resource<T>>({ status: "loading" });

  useEffect(() => {
    let disposed = false;
    void load().then(
      (value) => {
        if (!disposed) setResource({ status: "ready", value });
      },
      (cause) => {
        if (!disposed)
          setResource({ status: "error", message: errorMessage(cause) });
      },
    );
    return () => {
      disposed = true;
    };
  }, [load, attempt]);

  // 조회 · 리소스 다시 불러오기
  const retry = useCallback(() => {
    setResource({ status: "loading" });
    setAttempt((count) => count + 1);
  }, []);

  return { resource, retry };
}
