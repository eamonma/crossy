// The inline pill on a cells-words page (D22): the game frame finds and reads the puzzle, the top
// page shows the pill, and the worker carries word between them. Each frame here is the real
// bundled script in its own realm, over the few DOM calls it makes; the worker is the real relay.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EXTRACT_REQUEST } from "../messaging";
import { relayPill } from "../pill/relay";
import { syntheticCellsWords } from "./fixtures";

const PUZZLE =
  "https://games-service-prod.site.aws.wapo.pub/crossword/levels/daily/2026/12/";
const SITE = "https://www.washingtonpost.com";
const PAGE = `${SITE}/games/crossword/`;
const GAME = `${SITE}/games-static/games-crossword/v2.0.9/index.html`;

let script: string;
beforeAll(async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL("./content.ts", import.meta.url))],
    bundle: true,
    format: "iife",
    write: false,
    logLevel: "silent",
  });
  script = result.outputFiles[0]!.text;
});
afterEach(() => {
  vi.restoreAllMocks();
});

const settle = async () => {
  for (let i = 0; i < 4; i++)
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
};
const copyOf = <T>(value: T): T =>
  value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
const documentFor = (day: number) => ({ ...syntheticCellsWords, day });
const textFor = (day: number) => JSON.stringify(documentFor(day));

interface Entry {
  readonly name: string;
  readonly startTime: number;
}
type Listener = (
  message: unknown,
  sender: unknown,
  reply: (response: unknown) => void,
) => unknown;

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly classList = { add: () => {}, toggle: () => {} };
  readonly parts = new Map<string, FakeElement>();
  readonly listeners = new Map<string, () => void>();
  parent: FakeElement | null = null;
  disabled = false;
  textContent = "";
  src = "";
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

class Frame {
  readonly body = new FakeElement();
  readonly iframes: FakeElement[] = [];
  readonly sent: Array<{ url: string; answer: (t: string) => Promise<void> }> =
    [];
  readonly queued: Entry[] = [];
  readonly windowEvents = new Map<string, (event: object) => void>();
  readonly documentEvents = new Map<string, (event: object) => void>();
  readonly mutations = new Set<() => void>();
  readonly listeners: Listener[] = [];
  now = 100;
  deliver: (entries: readonly Entry[]) => void = () => {};

  constructor(
    readonly tab: Tab,
    readonly id: number,
    readonly url: string,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const frame = this;
    const realm: Record<string, unknown> = {
      URL,
      Response,
      AbortController,
      setTimeout,
      clearTimeout,
      crypto,
      location: new URL(url),
      console: { warn: () => {} },
      document: {
        body: this.body,
        documentElement: this.body,
        createElement: () => new FakeElement(),
        querySelectorAll: () => this.iframes,
        addEventListener: (type: string, run: (event: object) => void) =>
          this.documentEvents.set(type, run),
      },
      addEventListener: (type: string, run: (event: object) => void) =>
        this.windowEvents.set(type, run),
      requestAnimationFrame: () => 0,
      performance: { getEntriesByType: () => [], now: () => this.now },
      MutationObserver: class {
        constructor(private readonly run: () => void) {}
        observe(): void {
          frame.mutations.add(this.run);
        }
        disconnect(): void {
          frame.mutations.delete(this.run);
        }
      },
      PerformanceObserver: class {
        constructor(run: (list: { getEntries(): unknown }) => void) {
          frame.deliver = (entries) => run({ getEntries: () => entries });
        }
        observe(): void {}
        takeRecords(): Entry[] {
          return frame.queued.splice(0);
        }
      },
      fetch: (address: string) => {
        const startTime = this.now;
        return new Promise<Response>((resolve) => {
          this.sent.push({
            url: address,
            answer: async (text) => {
              this.now += 10;
              resolve(new Response(text));
              await settle();
              // The extension's own repeat is in the document's timing too.
              this.deliver([{ name: address, startTime }]);
              await settle();
            },
          });
        });
      },
      chrome: {
        runtime: {
          onMessage: { addListener: (l: Listener) => this.listeners.push(l) },
          sendMessage: (message: unknown) => tab.toWorker(this, message),
        },
        storage: {
          local: {
            get: () => Promise.resolve(copyOf(tab.stored)),
            set: (items: object) =>
              Promise.resolve(void Object.assign(tab.stored, items)),
          },
        },
      },
    };
    realm.window = realm;
    realm.top = id === 0 ? realm : {};
    runInContext(script, createContext(realm));
  }

  /** The page's request, delivered to the observer when it ends. */
  async requests(day: number, startTime = this.now + 5): Promise<void> {
    this.now = Math.max(this.now, startTime) + 10;
    this.deliver([{ name: `${PUZZLE}${day}`, startTime }]);
    await settle();
  }
  async plays(day: number): Promise<void> {
    await this.requests(day);
    await this.sent.at(-1)!.answer(textFor(day));
  }
  receive(message: unknown): Promise<unknown> {
    return new Promise((resolve) => {
      const waits = this.listeners.map((l) => l(copyOf(message), {}, resolve));
      if (!waits.includes(true)) resolve(undefined);
    });
  }
}

/** One browser tab and the worker behind it. The relay keeps nothing between calls. */
class Tab {
  readonly frames = new Map<number, Frame>();
  readonly played: Array<{ document: { day: number } }> = [];
  stored: Record<string, unknown> = {};
  workerDown = false;
  /** Lose the frame's reports, the way a dying frame can. */
  lose = false;

  open(id: number, url: string): Frame {
    const frame = new Frame(this, id, url);
    this.frames.set(id, frame);
    return frame;
  }

  async toWorker(from: Frame, message: unknown): Promise<unknown> {
    if (this.workerDown) throw new Error("no receiver");
    if ((message as { type: string }).type === "crossy/play") {
      this.played.push(copyOf(message) as never);
      return { ok: false, reason: "network" };
    }
    if (this.lose && from.id !== 0) return undefined;
    const sender = { id: "crossy", tab: { id: 7 }, frameId: from.id };
    return copyOf(
      await relayPill(copyOf(message), { ...sender, url: from.url }, "crossy", {
        toFrame: async (tabId, frameId, sent) => {
          expect(tabId).toBe(7);
          const frame = this.frames.get(frameId);
          if (frame === undefined) throw new Error("no frame");
          return copyOf(await frame.receive(sent));
        },
      }),
    );
  }
}

function openPage(url = PAGE) {
  const tab = new Tab();
  const top = tab.open(0, url);
  const element = new FakeElement();
  element.src = GAME;
  top.body.appendChild(element);
  top.iframes.push(element);
  const game = tab.open(3, GAME);
  return { tab, top, game, element };
}

const click = async (top: Frame, selector: ".play" | ".hide") => {
  top.body.children
    .find((c) => c.src === "")!
    .querySelector(selector)
    .listeners.get("click")!();
  await settle();
};
const pills = (frame: Frame) =>
  frame.body.children.filter((c) => c.src === "").length;

describe("the pill on a cells-words page (D22)", () => {
  it("waits for the frame's request, then mounts on the page, never in the frame", async () => {
    const { tab, top, game } = openPage();
    await settle();
    expect(game.sent).toHaveLength(0);
    await game.requests(28);
    expect(game.sent.map((s) => s.url)).toEqual([`${PUZZLE}28`]);
    expect(pills(top)).toBe(0);
    await game.sent[0]!.answer(textFor(28));
    expect([pills(top), pills(game)]).toEqual([1, 0]);
    await click(top, ".play");
    expect(tab.played).toEqual([
      { type: "crossy/play", format: "cells-words", document: documentFor(28) },
    ]);
    expect(game.sent).toHaveLength(1);
    expect(top.sent).toHaveLength(0);
  });

  it("mounts its own when the game is the top page", async () => {
    const tab = new Tab();
    const top = tab.open(0, GAME);
    await top.plays(28);
    expect(pills(top)).toBe(1);
    await click(top, ".play");
    expect(tab.played).toMatchObject([{ document: { day: 28 } }]);
    await top.requests(29);
    expect(pills(top)).toBe(0);
    await top.sent[1]!.answer("");
    expect(pills(top)).toBe(0);
  });

  it("stays off the site's other games", async () => {
    const { top, game } = openPage(`${SITE}/games/sudoku/`);
    await game.plays(28);
    expect([pills(top), pills(game)]).toEqual([0, 0]);
  });

  it("stays away when the puzzle does not read", async () => {
    const { top, game } = openPage();
    await game.requests(28);
    await game.sent[0]!.answer("");
    expect(pills(top)).toBe(0);
    expect(game.sent).toHaveLength(1);
  });

  it("fetches nothing where the solver hid it, and Hide lasts to the next date", async () => {
    const { tab, top, game } = openPage();
    await game.plays(27);
    await click(top, ".hide");
    expect(pills(top)).toBe(0);
    expect(tab.stored).toEqual({ pillDisabled: { "cells-words": true } });
    await game.requests(28);
    expect(game.sent).toHaveLength(1);
    expect(pills(top)).toBe(0);
  });

  it("does not take its own repeat, or the same date again, for another puzzle", async () => {
    const { top, game } = openPage();
    await game.plays(28);
    await game.requests(28);
    expect(game.sent).toHaveLength(1);
    expect(pills(top)).toBe(1);
  });

  it("takes the pill away at once for another date, then brings one with the new puzzle", async () => {
    const { tab, top, game } = openPage();
    await game.plays(27);
    await game.requests(28);
    expect(pills(top)).toBe(0);
    await game.sent[1]!.answer(textFor(28));
    expect(pills(top)).toBe(1);
    await click(top, ".play");
    expect(tab.played).toMatchObject([{ document: { day: 28 } }]);
  });

  it("goes away when the new date does not read", async () => {
    const { top, game } = openPage();
    await game.plays(27);
    await game.requests(28);
    await game.sent[1]!.answer("");
    expect(pills(top)).toBe(0);
    expect(game.sent).toHaveLength(2);
  });

  it("shows one pill, for the last date, when answers cross", async () => {
    const { tab, top, game } = openPage();
    for (const day of [27, 28, 27]) await game.requests(day);
    for (const index of [2, 1, 0])
      await game.sent[index]!.answer(textFor(index));
    expect(pills(top)).toBe(1);
    await click(top, ".play");
    expect(tab.played).toMatchObject([{ document: { day: 2 } }]);
  });

  it("keeps the newer date when our repeat of the older one started after it", async () => {
    const { tab, top, game } = openPage();
    await game.requests(27, 100);
    // The page asked for 28 at 105, before our repeat of 27 went out at 110.
    await game.sent[0]!.answer(textFor(27));
    await game.requests(28, 105);
    expect(game.sent.map((s) => s.url)).toEqual([`${PUZZLE}27`, `${PUZZLE}28`]);
    await game.sent[1]!.answer(textFor(28));
    await click(top, ".play");
    expect(tab.played).toMatchObject([{ document: { day: 28 } }]);
  });

  it("sends nothing when a click lands before the new date is reported", async () => {
    const { tab, top, game } = openPage();
    await game.plays(27);
    game.queued.push({ name: `${PUZZLE}28`, startTime: game.now });
    game.now += 10;
    await click(top, ".play");
    expect(tab.played).toEqual([]);
    expect(pills(top)).toBe(0);
    await game.sent[1]!.answer(textFor(28));
    expect(pills(top)).toBe(1);
  });
});

describe("the pill never outlives the game frame", () => {
  it("goes when the frame says it is leaving", async () => {
    const { top, game } = openPage();
    await game.plays(27);
    game.windowEvents.get("pagehide")!({});
    await settle();
    expect(pills(top)).toBe(0);
  });

  it("goes when the frame is removed without a word", async () => {
    const { tab, top, game, element } = openPage();
    await game.plays(27);
    tab.frames.delete(3);
    element.remove();
    for (const run of [...top.mutations]) run();
    await settle();
    expect(pills(top)).toBe(0);
  });

  it("goes when the frame reloads or navigates without a word, and comes back once", async () => {
    const { tab, top, game, element } = openPage();
    await game.plays(27);
    // The first load of the same document changes nothing.
    top.documentEvents.get("load")!({ target: element });
    await settle();
    expect(pills(top)).toBe(1);
    // A reloaded frame keeps its id.
    const reloaded = tab.open(3, GAME);
    top.documentEvents.get("load")!({ target: element });
    await settle();
    expect(pills(top)).toBe(0);
    await reloaded.plays(28);
    expect(pills(top)).toBe(1);
  });

  it("sends nothing on a click after the frame has gone unnoticed", async () => {
    const { tab, top, game } = openPage();
    await game.plays(27);
    tab.frames.delete(3);
    await click(top, ".play");
    expect(tab.played).toEqual([]);
    expect(pills(top)).toBe(0);
  });

  it("reports again when the page comes back from the back-forward cache", async () => {
    const { top, game } = openPage();
    await game.plays(27);
    game.windowEvents.get("pagehide")!({});
    game.windowEvents.get("pageshow")!({ persisted: true });
    await settle();
    expect(pills(top)).toBe(1);
    expect(game.sent).toHaveLength(1);
  });

  it("leaves one frame's pill alone when another frame leaves", async () => {
    const { tab, top, game } = openPage();
    const other = tab.open(4, GAME);
    await game.plays(27);
    other.windowEvents.get("pagehide")!({});
    await settle();
    expect(pills(top)).toBe(1);
  });
});

describe("the worker between them", () => {
  it("shows no pill anywhere when the relay fails", async () => {
    const { tab, top, game } = openPage();
    tab.workerDown = true;
    await game.plays(27);
    expect([pills(top), pills(game)]).toEqual([0, 0]);
  });

  it("offers a retry when the worker cannot be reached on a click", async () => {
    const { tab, top, game } = openPage();
    await game.plays(27);
    tab.workerDown = true;
    await click(top, ".play");
    expect(pills(top)).toBe(1);
    tab.workerDown = false;
    await click(top, ".play");
    expect(tab.played).toMatchObject([{ document: { day: 27 } }]);
  });

  it("sends nothing stale when word of the new date was lost", async () => {
    const { tab, top, game } = openPage();
    await game.plays(27);
    tab.lose = true;
    await game.plays(28);
    await click(top, ".play");
    expect(tab.played).toEqual([]);
    expect(pills(top)).toBe(0);
  });
});

describe("the pill and the popup share one fetch", () => {
  const found = {
    ok: true,
    format: "cells-words",
    document: documentFor(28),
  };
  it("answers the popup with the document the frame holds, read or on its way", async () => {
    const { game } = openPage();
    await game.requests(28);
    const early = game.receive({ type: EXTRACT_REQUEST });
    await game.sent[0]!.answer(textFor(28));
    expect(copyOf(await early)).toEqual(found);
    expect(copyOf(await game.receive({ type: EXTRACT_REQUEST }))).toEqual(
      found,
    );
    expect(game.sent).toHaveLength(1);
  });

  it("tries again for the popup after a failure", async () => {
    const { game } = openPage();
    await game.requests(28);
    await game.sent[0]!.answer("");
    const again = game.receive({ type: EXTRACT_REQUEST });
    await settle();
    await game.sent[1]!.answer(textFor(28));
    expect(await again).toMatchObject({ ok: true });
  });
});
