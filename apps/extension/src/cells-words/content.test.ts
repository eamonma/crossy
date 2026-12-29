// The content script itself, loaded once per simulated frame and asked through the popup's own
// request path. The tab below follows the browser's rule: the first frame to reply wins, and a
// frame whose listener returns nothing has no say.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestExtraction } from "../messaging";
import type { ExtractRequest, ExtractResponse } from "../messaging";
import { syntheticCellsWords, syntheticCellsWordsResponse } from "./fixtures";

const PUZZLE =
  "https://games-service-prod.site.aws.wapo.pub/crossword/levels/daily/2026/12/";

interface Entry {
  readonly name: string;
  readonly startTime: number;
}
type Listener = (
  message: unknown,
  sender: unknown,
  sendResponse: (response: ExtractResponse) => void,
) => boolean | undefined;

interface Frame {
  readonly listener: Listener;
  /** The document's timing buffer, read when the frame is asked. */
  readonly buffer: Entry[];
  /** Deliver entries to the frame's observer. */
  readonly observe: (entries: readonly Entry[]) => void;
  readonly observed: unknown[];
  /** Queued for the observer but not yet delivered to its callback. */
  readonly queued: Entry[];
}

let current: Frame | null = null;
const send = vi.fn<typeof fetch>();

async function loadFrame(buffer: Entry[] = []): Promise<Frame> {
  let listener: Listener | undefined;
  let observe: Frame["observe"] = () => {};
  const observed: unknown[] = [];
  const queued: Entry[] = [];
  vi.stubGlobal("chrome", {
    runtime: {
      onMessage: { addListener: (added: Listener) => (listener = added) },
    },
    // The pill is hidden here, so only the popup asks: pill.test.ts holds the pill.
    storage: {
      local: {
        get: () => Promise.resolve({ pillDisabled: { "cells-words": true } }),
      },
    },
  });
  vi.stubGlobal(
    "PerformanceObserver",
    class {
      constructor(callback: (list: { getEntries(): unknown }) => void) {
        observe = (entries) => callback({ getEntries: () => entries });
      }
      observe(options: unknown): void {
        observed.push(options);
      }
      takeRecords(): Entry[] {
        return queued.splice(0);
      }
    },
  );
  vi.resetModules();
  await import("./content");
  return { listener: listener!, buffer, observe, observed, queued };
}

/** chrome.tabs.sendMessage over these frames; frames[0] is the top one. */
function tab(frames: readonly Frame[]) {
  return (
    message: ExtractRequest,
    options?: { frameId: number },
  ): Promise<unknown> =>
    new Promise((resolve) => {
      const asked = options ? [frames[options.frameId]!] : frames;
      let waiting = false;
      for (const frame of asked) {
        current = frame;
        if (frame.listener(message, {}, resolve) === true) waiting = true;
      }
      if (!waiting) resolve(undefined);
    });
}

beforeEach(() => {
  const top = {};
  vi.stubGlobal("window", Object.assign(top, { top }));
  vi.stubGlobal("performance", {
    now: () => 0,
    getEntriesByType: (type: string) =>
      type === "resource" ? (current?.buffer ?? []) : [],
  });
  vi.stubGlobal("fetch", send);
  send.mockImplementation(() =>
    Promise.resolve(new Response(syntheticCellsWordsResponse)),
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  send.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const found = {
  ok: true,
  format: "cells-words",
  document: syntheticCellsWords,
};

describe("the cells-words content script", () => {
  it("makes no request when the page made none, and says no crossword (D21)", async () => {
    const frame = await loadFrame([
      { name: "https://ads.example/pixel", startTime: 1 },
    ]);
    expect(await requestExtraction(tab([frame]))).toEqual({
      ok: false,
      reason: "noPuzzle",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("requests nothing until the popup asks", async () => {
    const frame = await loadFrame([{ name: `${PUZZLE}28`, startTime: 1 }]);
    frame.observe([{ name: `${PUZZLE}28`, startTime: 1 }]);
    expect(send).not.toHaveBeenCalled();
  });

  it("repeats the page's latest request, credentials omitted", async () => {
    const frame = await loadFrame([
      { name: `${PUZZLE}28`, startTime: 9 },
      { name: `${PUZZLE}27`, startTime: 5 },
    ]);
    expect(await requestExtraction(tab([frame]))).toEqual(found);
    expect(send).toHaveBeenCalledExactlyOnceWith(`${PUZZLE}28`, {
      credentials: "omit",
    });
  });

  it("remembers an observed request that the full timing buffer dropped", async () => {
    const frame = await loadFrame();
    expect(frame.observed).toEqual([{ type: "resource", buffered: true }]);
    frame.observe([{ name: `${PUZZLE}27`, startTime: 5 }]);
    frame.observe([{ name: `${PUZZLE}28`, startTime: 9 }]);
    frame.observe([{ name: "https://ads.example/pixel", startTime: 12 }]);
    expect(await requestExtraction(tab([frame]))).toEqual(found);
    expect(send.mock.calls[0]![0]).toBe(`${PUZZLE}28`);
  });

  it("reads a request still queued for the observer when the popup asks", async () => {
    const frame = await loadFrame();
    frame.queued.push({ name: `${PUZZLE}28`, startTime: 9 });
    expect(await requestExtraction(tab([frame]))).toEqual(found);
  });

  it("lets the frame that has the request answer, wherever it sits", async () => {
    const holder = await loadFrame([{ name: `${PUZZLE}28`, startTime: 1 }]);
    const idle = await loadFrame();
    const other = await loadFrame();
    for (const frames of [
      [idle, holder, other],
      [holder, idle, other],
      [idle, other, holder],
    ])
      expect(await requestExtraction(tab(frames))).toEqual(found);
    // The holder keeps what it read, so asking again sends nothing.
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports the holder's failure, not an idle frame's silence", async () => {
    send.mockImplementation(() => Promise.resolve(new Response("")));
    const idle = await loadFrame();
    const holder = await loadFrame([{ name: `${PUZZLE}28`, startTime: 1 }]);
    expect(await requestExtraction(tab([idle, holder]))).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("says no crossword once when no frame has a request", async () => {
    const frames = [await loadFrame(), await loadFrame()];
    expect(await requestExtraction(tab(frames))).toEqual({
      ok: false,
      reason: "noPuzzle",
    });
    expect(send).not.toHaveBeenCalled();
  });
});
