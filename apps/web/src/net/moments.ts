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

/** A hidden tab asks this seldom, and only for its first hour, so one that is forgotten does not ask for
 * ever (PROTOCOL.md section 12d, "When to ask"). */
export const HIDDEN_EVERY_MS = 2 * 60_000;
export const HIDDEN_FOR_MS = 60 * 60_000;

export function hiddenMoments(tell: () => void): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = (): void => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const turned = (): void => {
    stop();
    if (document.visibilityState !== "hidden") return;
    const since = Date.now();
    timer = setInterval(() => {
      const hidden = Date.now() - since;
      if (hidden >= HIDDEN_FOR_MS) stop();
      if (hidden <= HIDDEN_FOR_MS) tell();
    }, HIDDEN_EVERY_MS);
  };
  turned();
  document.addEventListener("visibilitychange", turned);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", turned);
  };
}

/** A browser may keep a hidden tab's timers back a little. */
const NEARLY_MS = 5_000;

/** Of several tabs, one asks: each says when it has read `what`, and a hidden one leaves alone what any
 * has read since its own last turn. */
export function oneTab(
  what: string,
  you: string,
): { readonly read: () => void; readonly mayRead: () => boolean } {
  const key = `crossy:read:${what}`;
  return {
    read: () => {
      try {
        localStorage.setItem(key, JSON.stringify([you, Date.now()]));
      } catch {
        // Then every hidden tab asks for itself.
      }
    },
    mayRead: () => {
      try {
        const [whose, at] = JSON.parse(localStorage.getItem(key) ?? "[]") as [
          unknown,
          unknown,
        ];
        if (whose !== you || typeof at !== "number") return true;
        const ago = Date.now() - at;
        return ago < 0 || ago >= HIDDEN_EVERY_MS - NEARLY_MS;
      } catch {
        return true;
      }
    },
  };
}
