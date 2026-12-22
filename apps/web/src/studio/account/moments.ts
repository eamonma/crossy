// When to ask the account again, from the page: coming back to it, coming back online, and every
// half minute while it can be seen. There is no push channel.
import type { Moment } from "../contracts";

export const TICK_MS = 30_000;

export function pageMoments(tell: (moment: Moment) => void): () => void {
  const back = (): void => {
    if (document.visibilityState === "visible") tell("look");
  };
  const online = (): void => tell("online");
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") tell("tick");
  }, TICK_MS);
  document.addEventListener("visibilitychange", back);
  window.addEventListener("focus", back);
  window.addEventListener("online", online);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", back);
    window.removeEventListener("focus", back);
    window.removeEventListener("online", online);
  };
}
