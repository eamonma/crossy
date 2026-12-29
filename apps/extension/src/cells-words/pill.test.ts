// The inline pill on a cells-words page (D22): the frame that made the request shows it, once,
// and it always holds the puzzle on screen. The real mount runs over the few DOM calls it makes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXTRACT_REQUEST } from "../messaging";
import type { ExtractRequest, ExtractResponse } from "../messaging";
import { syntheticCellsWords } from "./fixtures";

const PUZZLE =
  "https://games-service-prod.site.aws.wapo.pub/crossword/levels/daily/2026/12/";

interface Entry {
  readonly name: string;
  readonly startTime: number;
}

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly classList = { add: () => {}, toggle: () => {} };
  readonly parts = new Map<string, FakeElement>();
  readonly listeners = new Map<string, () => void>();
  parent: FakeElement | null = null;
  disabled = false;
  get isConnected(): boolean {
    return this.parent !== null;
  }
  setAttribute(): void {}
  removeAttribute(): void {}
  attachShadow(): FakeElement {
    return this;
  }
  querySelector(selector: string): FakeElement {
    const part = this.parts.get(selector) ?? new FakeElement();
    this.parts.set(selector, part);
    return part;
  }
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }
  appendChild(child: FakeElement): void {
    child.parent = this;
    this.children.push(child);
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
}

/** Fetches held open until the test answers them. */
interface Sent {
  readonly url: string;
  readonly answer: (body: string) => Promise<void>;
}

let body: FakeElement;
let sent: Sent[];
let played: unknown[];
let stored: Record<string, unknown>;
let queued: Entry[];
let now: number;
let deliver: (entries: readonly Entry[]) => void;
let ask: (message: ExtractRequest) => Promise<ExtractResponse>;

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const documentFor = (day: number) => ({ ...syntheticCellsWords, day });

async function loadFrame(kind: "inner" | "top"): Promise<void> {
  const self = { top: {} as unknown };
  if (kind === "top") self.top = self;
  vi.stubGlobal("window", self);
  vi.resetModules();
  await import("./content");
}

/** The page's request, delivered to the observer when it ends. */
async function pageRequests(day: number, startTime = now + 5): Promise<void> {
  now = Math.max(now, startTime) + 10;
  deliver([{ name: `${PUZZLE}${day}`, startTime }]);
  await settle();
}

/** Answer the extension's own repeat, which the page's resource timing then reports too. */
async function answer(index: number, text: string): Promise<void> {
  await sent[index]!.answer(text);
  await settle();
}

const pills = () => body.children;
const click = async (selector: ".play" | ".hide") => {
  pills()[0]!.querySelector(selector).listeners.get("click")!();
  await settle();
};

beforeEach(() => {
  body = new FakeElement();
  sent = [];
  played = [];
  stored = {};
  queued = [];
  now = 100;
  vi.stubGlobal("document", {
    body,
    documentElement: body,
    createElement: () => new FakeElement(),
  });
  vi.stubGlobal(
    "MutationObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("performance", { getEntriesByType: () => [], now: () => now });
  vi.stubGlobal(
    "PerformanceObserver",
    class {
      constructor(callback: (list: { getEntries(): unknown }) => void) {
        deliver = (entries) => callback({ getEntries: () => entries });
      }
      observe(): void {}
      takeRecords(): Entry[] {
        return queued.splice(0);
      }
    },
  );
  vi.stubGlobal("chrome", {
    runtime: {
      onMessage: {
        addListener: (
          listener: (
            message: unknown,
            sender: unknown,
            reply: (response: ExtractResponse) => void,
          ) => unknown,
        ) => {
          ask = (message) =>
            new Promise((resolve) => listener(message, {}, resolve));
        },
      },
      sendMessage: (message: unknown) => {
        played.push(message);
        return Promise.resolve({ ok: false, reason: "network" });
      },
    },
    storage: {
      local: {
        get: () => Promise.resolve({ ...stored }),
        set: (items: object) => Promise.resolve(Object.assign(stored, items)),
      },
    },
  });
  vi.stubGlobal("fetch", (url: string) => {
    const startTime = now;
    return new Promise<Response>((resolve) => {
      sent.push({
        url,
        answer: async (text) => {
          now += 10;
          resolve(new Response(text));
          await settle();
          deliver([{ name: url, startTime }]);
        },
      });
    });
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the pill on a cells-words page (D22)", () => {
  it("waits for the page's request, then mounts once the puzzle reads", async () => {
    await loadFrame("inner");
    await settle();
    expect(sent).toHaveLength(0);
    await pageRequests(28);
    expect(sent.map((s) => s.url)).toEqual([`${PUZZLE}28`]);
    expect(pills()).toHaveLength(0);
    await answer(0, JSON.stringify(documentFor(28)));
    expect(pills()).toHaveLength(1);
    await click(".play");
    expect(played).toEqual([
      {
        type: "crossy/play",
        format: "cells-words",
        document: documentFor(28),
      },
    ]);
  });

  it("never shows in the top frame, and fetches nothing for it there", async () => {
    await loadFrame("top");
    await pageRequests(28);
    expect(sent).toHaveLength(0);
    expect(pills()).toHaveLength(0);
  });

  it("stays away when the puzzle does not read", async () => {
    await loadFrame("inner");
    await pageRequests(28);
    await answer(0, "");
    expect(pills()).toHaveLength(0);
    expect(sent).toHaveLength(1);
  });

  it("fetches nothing where the solver hid it, and Hide lasts to the next date", async () => {
    await loadFrame("inner");
    await pageRequests(27);
    await answer(0, JSON.stringify(documentFor(27)));
    await click(".hide");
    expect(pills()).toHaveLength(0);
    expect(stored).toEqual({ pillDisabled: { "cells-words": true } });
    await pageRequests(28);
    expect(sent).toHaveLength(1);
    expect(pills()).toHaveLength(0);
  });

  it("does not take its own repeat for another request", async () => {
    await loadFrame("inner");
    await pageRequests(28);
    await answer(0, JSON.stringify(documentFor(28)));
    await pageRequests(28);
    expect(sent).toHaveLength(1);
    expect(pills()).toHaveLength(1);
  });

  it("replaces the puzzle when the page asks for another date", async () => {
    await loadFrame("inner");
    await pageRequests(27);
    await answer(0, JSON.stringify(documentFor(27)));
    await pageRequests(28);
    // The earlier puzzle is gone at once, not when the new one arrives.
    expect(pills()).toHaveLength(0);
    await answer(1, JSON.stringify(documentFor(28)));
    expect(pills()).toHaveLength(1);
    await click(".play");
    expect(played).toMatchObject([{ document: { day: 28 } }]);
  });

  it("goes away when the new date does not read", async () => {
    await loadFrame("inner");
    await pageRequests(27);
    await answer(0, JSON.stringify(documentFor(27)));
    await pageRequests(28);
    await answer(1, "");
    expect(pills()).toHaveLength(0);
    expect(sent).toHaveLength(2);
  });

  it("shows one pill, for the last date, when answers cross", async () => {
    await loadFrame("inner");
    await pageRequests(27);
    await pageRequests(28);
    await pageRequests(27);
    for (const index of [2, 1, 0])
      await answer(index, JSON.stringify(documentFor(index)));
    expect(pills()).toHaveLength(1);
    await click(".play");
    expect(played).toMatchObject([{ document: { day: 2 } }]);
  });

  it("keeps the newer date when our repeat of the older one started after it", async () => {
    await loadFrame("inner");
    await pageRequests(27, 100);
    // The page asked for 28 at 105, before our repeat of 27 went out at 110.
    await answer(0, JSON.stringify(documentFor(27)));
    await pageRequests(28, 105);
    expect(sent.map((s) => s.url)).toEqual([`${PUZZLE}27`, `${PUZZLE}28`]);
    await answer(1, JSON.stringify(documentFor(28)));
    await click(".play");
    expect(played).toMatchObject([{ document: { day: 28 } }]);
  });

  it("sends nothing when a click lands before the observer reports the new date", async () => {
    await loadFrame("inner");
    await pageRequests(27);
    await answer(0, JSON.stringify(documentFor(27)));
    queued.push({ name: `${PUZZLE}28`, startTime: now });
    now += 10;
    await click(".play");
    expect(played).toEqual([]);
    expect(pills()).toHaveLength(0);
    await answer(1, JSON.stringify(documentFor(28)));
    expect(pills()).toHaveLength(1);
  });
});

describe("the pill and the popup share one fetch", () => {
  it("answers the popup with the document the pill holds, read or on its way", async () => {
    await loadFrame("inner");
    await pageRequests(28);
    const early = ask({ type: EXTRACT_REQUEST });
    await answer(0, JSON.stringify(documentFor(28)));
    const found = {
      ok: true,
      format: "cells-words",
      document: documentFor(28),
    };
    expect(await early).toEqual(found);
    expect(await ask({ type: EXTRACT_REQUEST })).toEqual(found);
    expect(sent).toHaveLength(1);
  });

  it("tries again for the popup after a failure", async () => {
    await loadFrame("inner");
    await pageRequests(28);
    await answer(0, "");
    const again = ask({ type: EXTRACT_REQUEST });
    await settle();
    await answer(1, JSON.stringify(documentFor(28)));
    expect(await again).toMatchObject({ ok: true });
  });
});
