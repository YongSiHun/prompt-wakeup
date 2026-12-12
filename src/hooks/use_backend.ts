import { useEffect } from "react";
import { errorMessage } from "../lib/errors";
import { subscribeToApp } from "../services/tasks";
import { useAppStore } from "../stores/app_store";

// IPC · 이벤트 연결 후 앱 상태 초기화
export function useBackend(
  navigate: (page: string) => void,
  requestClose: () => void,
) {
  useEffect(() => {
    const store = useAppStore.getState();
    let disposed = false;
    // IPC · 앱이 열린 동안에만 이벤트 반영
    function whileMounted<Args extends unknown[]>(
      handle: (...args: Args) => void,
    ) {
      return (...args: Args) => {
        if (!disposed) handle(...args);
      };
    }

    const subscriptions = subscribeToApp({
      refresh: whileMounted(() => void store.refresh()),
      reportError: whileMounted((cause: string) =>
        store.setError(errorMessage(cause)),
      ),
      navigate: whileMounted(navigate),
      requestClose: whileMounted(requestClose),
    });
    void Promise.allSettled(subscriptions).then((results) => {
      if (disposed) return;
      const failed = results.find((result) => result.status === "rejected");
      if (failed) store.setError(errorMessage(failed.reason));
      store.initialize();
    });
    return () => {
      disposed = true;
      subscriptions.forEach((subscription) => {
        void subscription.then(
          (unlisten) => unlisten(),
          () => {},
        );
      });
    };
  }, [navigate, requestClose]);
}
