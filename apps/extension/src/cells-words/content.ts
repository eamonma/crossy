// Content script for the cells-words format, in every frame of the publisher's games pages
// (manifest matches). Deliberately dumb (D21): when the popup asks, repeat the puzzle request
// this document already made and hand the response over verbatim. No request seen, no request
// sent. No inline pill: the popup is the path that must work (D22).
//
// It starts at document_start to watch requests as they happen. The timing buffer holds 250
// entries by default and an ad-heavy page can fill it before the puzzle loads; an observer
// still receives entries the full buffer drops.

import { EXTRACT_REQUEST, respondWith } from "../messaging";
import type { ExtractRequest, ExtractResponse } from "../messaging";
import { latestPuzzleRequest } from "./detect";
import type { RequestEntry } from "./detect";
import { fetchCellsWords } from "./extract";

let seen: RequestEntry | null = null;

function note(entries: readonly RequestEntry[]): void {
  seen = latestPuzzleRequest(seen === null ? entries : [seen, ...entries]);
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
    // The observer's callback runs late on a busy page; take what is still queued for it.
    note(performance.getEntriesByType("resource"));
    note(observer.takeRecords() as PerformanceResourceTiming[]);
    if (seen === null) {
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
    void fetchCellsWords(seen.name, (url, init) => fetch(url, init)).then(
      (result) => sendResponse(respondWith("cells-words", result)),
    );
    return true; // keep the reply channel open for the async fetch
  },
);
