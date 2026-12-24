import { useSyncExternalStore } from "react";

const subscribe = (hear: () => void): (() => void) => {
  document.addEventListener("visibilitychange", hear);
  return () => document.removeEventListener("visibilitychange", hear);
};

/** Whether the page can be seen. Nothing moves and nothing counts while it cannot. */
export const useAwake = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => document.visibilityState === "visible",
    () => true,
  );
