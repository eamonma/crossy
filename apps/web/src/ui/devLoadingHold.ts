// The dev-only loading hold: `?holdLoading=<ms>` delays every useResource loader so a reviewer
// can stand a list's loading skeleton and look at it (docs/design/loading.md). useResource reads
// it only under import.meta.env.DEV, so production builds drop the branch; tests never mount
// the hook. Like `?demo=1`, a dev surface keeps its query form.

/** The longest hold honored: a stray extra zero should not wedge the page. */
const MAX_HOLD_MS = 60_000;

/** The requested hold in milliseconds from a location search string; 0 when absent or junk. */
export function holdLoadingMs(search: string): number {
  const raw = new URLSearchParams(search).get("holdLoading");
  if (raw === null || !/^\d+$/.test(raw)) return 0;
  return Math.min(MAX_HOLD_MS, Number(raw));
}

/** Run `loader` after the hold named in the current URL (no hold, no delay). */
export function withDevLoadingHold<T>(
  loader: () => Promise<T>,
): () => Promise<T> {
  return () => {
    const ms = holdLoadingMs(window.location.search);
    if (ms === 0) return loader();
    return new Promise<void>((resolve) => setTimeout(resolve, ms)).then(loader);
  };
}
