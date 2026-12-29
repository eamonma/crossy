// The ways a page can end, for what is still to be said when it does. A phone may end a hidden page without
// another word, so hidden counts as closed.

/** Told when this page may not be here later. Returns how to stop. */
export function pageEnds(tell: () => void): () => void {
  const hide = (): void => {
    if (document.visibilityState === "hidden") tell();
  };
  document.addEventListener("visibilitychange", hide);
  window.addEventListener("pagehide", tell);
  return () => {
    document.removeEventListener("visibilitychange", hide);
    window.removeEventListener("pagehide", tell);
  };
}
