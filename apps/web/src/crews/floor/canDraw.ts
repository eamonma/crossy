// Whether this browser can draw a crew's puzzles laid out (painter.ts). Asked before any of it is loaded.
// Where it cannot, or once it no longer can, a crew's page is its table and a list, as it always was.

let can: boolean | null = null;

export function canDraw(): boolean {
  can ??= probe();
  return can;
}

/** Drawing failed, or the browser took it away: the list, until the app is opened again. */
export function cannotDraw(): void {
  can = false;
}

function probe(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", {
      // Drawn by the processor it would be a slide show, and the list is better than that.
      failIfMajorPerformanceCaveat: true,
    });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl != null;
  } catch {
    return false;
  }
}
