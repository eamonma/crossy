// The cells-words pill across frames (D22). The game sits in a frame that can be any size, and
// the pill belongs in the window's corner, so the frame that has the puzzle reports it and the
// top page shows the pill. The report is a key, never the puzzle: the top page asks the frame for
// that key when it mounts and again on every click, so a click cannot send a puzzle the frame has
// moved on from, or one whose frame is gone. The worker carries both ways (pill/relay.ts); if it
// cannot, there is no pill.

import type { ExtractResponse } from "../messaging";
import { PILL_ASK, PILL_HELD, PILL_REPORT, PILL_SHOW } from "../pill/messages";
import type { PillAsk, PillHeld, PillReport, PillShow } from "../pill/messages";
import { maybeMountPill } from "../pill/mount";
import { loadPillDisabled, pillSiteForUrl } from "../pill/toggle";

const SITE = "cells-words";

/** What a pill needs of its puzzle: null once it is gone. Rejects if nobody could be asked. */
type Source = () => Promise<ExtractResponse | null>;

/** One pill per page: a new one always takes the last one's place. */
let shown: AbortController | null = null;

function show(source: Source): AbortSignal {
  shown?.abort();
  const mine = new AbortController();
  shown = mine;
  void maybeMountPill(
    SITE,
    async () =>
      (await source().catch(() => null)) ?? { ok: false, reason: "noPuzzle" },
    { signal: mine.signal, current: source },
  );
  return mine.signal;
}

/** The puzzle this document asked for last. */
export interface FramePuzzle {
  /** Notice a request not yet reported, before anyone relies on `followPuzzle`'s last call. */
  readonly catchUp: () => void;
  readonly read: () => Promise<ExtractResponse>;
}

let current: { readonly key: string; readonly puzzle: FramePuzzle } | null =
  null;

async function report(key: string | null): Promise<void> {
  try {
    await chrome.runtime.sendMessage({
      type: PILL_REPORT,
      key,
    } satisfies PillReport);
  } catch {
    // No worker, no pill: the popup still works. A pill left up from before finds out on a
    // click that its puzzle is gone.
  }
}

/** This document asked for a new puzzle: replace whatever pill the last one had. */
export function followPuzzle(puzzle: FramePuzzle, inTopFrame: boolean): void {
  const mine = { key: crypto.randomUUID(), puzzle };
  current = mine;
  if (inTopFrame) {
    // The game opened as the page itself, so nothing has to be carried.
    show(() => {
      puzzle.catchUp();
      return current === mine ? puzzle.read() : Promise.resolve(null);
    });
    return;
  }
  void report(null);
  void (async () => {
    // Hidden means no fetch either; the top page checks again as it mounts.
    if ((await loadPillDisabled())[SITE] === true) return;
    if (current !== mine) return;
    const { ok } = await puzzle.read();
    if (ok && current === mine) void report(mine.key);
  })();
}

/** The game frame's half: answer for its puzzle, and say so when the document goes. */
export function serveFrame(): void {
  chrome.runtime.onMessage.addListener(
    (
      message: unknown,
      _sender,
      sendResponse: (response: ExtractResponse) => void,
    ): boolean | undefined => {
      const held = message as PillHeld | null;
      if (held?.type !== PILL_HELD) return;
      current?.puzzle.catchUp();
      if (current === null || current.key !== held.key) return;
      void current.puzzle.read().then(sendResponse);
      return true;
    },
  );
  addEventListener("pagehide", () => {
    if (current !== null) void report(null);
  });
  // Back from the back-forward cache with its puzzle still on screen.
  addEventListener("pageshow", (event) => {
    if (event.persisted && current !== null)
      followPuzzle(current.puzzle, false);
  });
}

/** The top page's half: show the pill for the frame that reports a puzzle. */
export function servePage(): void {
  let from: number | null = null;
  chrome.runtime.onMessage.addListener((message: unknown): undefined => {
    const report = message as PillShow | null;
    if (report?.type !== PILL_SHOW) return;
    const { frameId, key } = report;
    if (key === null) {
      // Another frame with nothing to show has no say over this one's pill.
      if (from === frameId) shown?.abort();
      return;
    }
    if (pillSiteForUrl(location.href) !== SITE) return;
    from = frameId;
    const ask: Source = async () =>
      (await chrome.runtime.sendMessage({
        type: PILL_ASK,
        frameId,
        key,
      } satisfies PillAsk)) as ExtractResponse | null;
    watchFrames(ask, show(ask));
  });
}

/**
 * A frame can go without its report arriving, so when one of this host's frames loads or leaves
 * the page, ask whether the puzzle is still there. The DOM only prompts the question: the frame
 * answers it.
 */
function watchFrames(ask: Source, signal: AbortSignal): void {
  let frames = [...document.querySelectorAll("iframe")].filter((frame) =>
    frame.src.startsWith(`${location.origin}/`),
  );
  const mine = shown;
  const check = async (): Promise<void> => {
    const answer = await ask().catch(() => null);
    if (answer?.ok !== true) mine?.abort();
  };
  document.addEventListener(
    "load",
    (event) => {
      if (frames.some((frame) => frame === event.target)) void check();
    },
    { capture: true, signal },
  );
  const observer = new MutationObserver(() => {
    const left = frames.filter((frame) => frame.isConnected);
    if (left.length === frames.length) return;
    frames = left;
    void check();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  signal.addEventListener("abort", () => observer.disconnect());
}
