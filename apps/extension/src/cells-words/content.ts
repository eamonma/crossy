// Content script for the cells-words format, in every frame of the publisher's games pages
// (manifest matches). Deliberately dumb (D21): repeat the puzzle request this document already
// made and hand the response over verbatim. No request seen, no request sent.
//
// It starts at document_start to watch requests as they happen. The timing buffer holds 250
// entries by default and an ad-heavy page can fill it before the puzzle loads; an observer
// still receives entries the full buffer drops.
//
// The inline pill (D22) follows that request: the frame that made it mounts the pill when the
// observer reports it, and a request for another date replaces the puzzle the pill holds. The
// top frame never shows one, so there is never more than the game frame's.

import { EXTRACT_REQUEST, respondWith } from "../messaging";
import type { ExtractRequest, ExtractResponse } from "../messaging";
import { maybeMountPill } from "../pill/mount";
import { latestPuzzleRequest } from "./detect";
import type { RepeatWindow, RequestEntry } from "./detect";
import { fetchCellsWords } from "./extract";

const inTopFrame = window.top === window;

/** Every puzzle request in this document's timing, our repeats included. */
const requests = new Map<string, RequestEntry>();
const repeats: Array<RepeatWindow & { until: number }> = [];
let latest: RequestEntry | null = null;

/** The latest document, or the fetch that will bring it: the pill and the popup share it. */
let held: { url: string; response: Promise<ExtractResponse> } | null = null;

/** Aborted when the page asks for another puzzle. */
let shown: AbortController | null = null;

/** Every repeat sent so far has started by now. */
function closeRepeats(): void {
  const now = performance.now();
  for (const repeat of repeats) repeat.until = Math.min(repeat.until, now);
}

function read({
  name: url,
  startTime: page,
}: RequestEntry): Promise<ExtractResponse> {
  if (held?.url === url) return held.response;
  const from = performance.now();
  const repeat = { name: url, page, from, until: Infinity };
  repeats.push(repeat);
  const response = fetchCellsWords(url, (u, init) => fetch(u, init)).then(
    (result) => {
      closeRepeats();
      // A failure is not kept, so the popup can try again.
      if (!result.ok && held === mine) held = null;
      return respondWith("cells-words", result);
    },
  );
  const mine = { url, response };
  held = mine;
  return response;
}

function note(entries: readonly RequestEntry[]): void {
  const before = latest?.name;
  for (const { name, startTime } of entries)
    if (latestPuzzleRequest([{ name, startTime }]) !== null)
      requests.set(`${startTime} ${name}`, { name, startTime });
  latest = latestPuzzleRequest([...requests.values()], repeats);
  // The same address again is the same puzzle, so there is nothing to replace.
  if (inTopFrame || latest === null || latest.name === before) return;
  const request = latest;
  closeRepeats();
  shown?.abort();
  shown = new AbortController();
  void maybeMountPill("cells-words", () => read(request), {
    signal: shown.signal,
    catchUp,
  });
}

/** The observer's callback runs late on a busy page; take what is still queued for it. */
function catchUp(): void {
  note([
    ...performance.getEntriesByType("resource"),
    ...observer.takeRecords(),
  ] as PerformanceResourceTiming[]);
}

const observer = new PerformanceObserver((list) => note(list.getEntries()));
observer.observe({ type: "resource", buffered: true });

chrome.runtime.onMessage.addListener(
  (
    message: unknown,
    _sender,
    sendResponse: (response: ExtractResponse) => void,
  ): boolean | undefined => {
    const request = message as ExtractRequest | null;
    if (request?.type !== EXTRACT_REQUEST) return;
    catchUp();
    if (latest === null) {
      // The first reply wins, so a frame with nothing stays silent and cannot beat the frame
      // that has the request. The top frame speaks only when asked to settle it (messaging.ts).
      if (request.settle !== true) return;
      sendResponse(
        respondWith("cells-words", {
          ok: false,
          reason: "noPuzzle",
          detail: "requestNotSeen",
        }),
      );
      return;
    }
    void read(latest).then(sendResponse);
    return true; // keep the reply channel open for the async fetch
  },
);
