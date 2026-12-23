// When to ask the server again, from the page: coming back to it, coming back online, and every
// half minute while it can be seen. There is no push channel. The Studio's account and crews share it.

/** A good moment to ask again. `tick`: now and then while the page can be seen. `look`: someone came
 * back to it. `online`: a call that failed may work now. */
export type Moment = "tick" | "look" | "online";

export const TICK_MS = 30_000;

export function pageMoments(
  tell: (moment: Moment) => void,
  every: number = TICK_MS,
): () => void {
  const back = (): void => {
    if (document.visibilityState === "visible") tell("look");
  };
  const online = (): void => tell("online");
  const timer = setInterval(() => {
    if (document.visibilityState === "visible") tell("tick");
  }, every);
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
