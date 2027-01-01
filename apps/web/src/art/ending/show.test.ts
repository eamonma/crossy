// @vitest-environment happy-dom
// When an ending is shown and what the finish waits for (PROTOCOL.md section 12, "Showing an ending").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CUT_MS,
  EndingShow,
  LATE_MS,
  SETTLE_MS,
  STILL_MS,
  TAIL_MS,
} from "./show";
import type { EndingView } from "./show";
import type { Unpacked } from "./reel";
import { BACK_MS } from "./stripPlay";
import { gif } from "./films.test-util";

const HASH = "e4d1".repeat(16);
const LAYER = {
  picture: HASH,
  alt: "A heron lands",
  frame: { x: -0.1, y: 0, w: 5, h: 5 },
  over: true,
};
/** So many frames of so many hundredths of a second. */
const moving = (frames: number, cs: number) =>
  gif(
    4,
    4,
    Array.from({ length: frames }, () => ({ x: 0, y: 0, w: 4, h: 4, cs })),
  );
/** 12 frames, 1.2 seconds. */
const SHORT = moving(12, 10);

/** Every picture laid on any canvas, by canvas. */
let laid: Map<object, number>;
beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  laid = new Map();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return {
        drawImage: () => laid.set(this, (laid.get(this) ?? 0) + 1),
        clearRect: () => {},
        getImageData: () => null,
        putImageData: () => {},
      } as unknown as RenderingContext;
    } as never,
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const after = <T>(ms: number, value: T) =>
  new Promise<T>((done) => setTimeout(() => done(value), ms));
function room({
  asks = 20,
  reads = 20,
  answer = () => Response.json({ art: [LAYER] }),
  picture = SHORT,
}: {
  asks?: number;
  reads?: number;
  answer?: () => Response;
  picture?: Uint8Array<ArrayBuffer>;
} = {}) {
  const ask = vi.fn(() => after(asks, null).then(answer));
  const read = vi.fn((hash: string) => {
    void hash;
    return after(reads, new Response(new Blob([picture])));
  });
  const show = new EndingShow({ ask, read, grid: { cols: 5, rows: 5 } }, () =>
    Promise.resolve({ width: 4, height: 4 } as Unpacked),
  );
  const seen: (EndingView["shows"] | "over")[] = [];
  let before = show.view();
  show.subscribe(() => {
    const now = show.view();
    if (now.shows !== before.shows) seen.push(now.shows);
    if (now.over !== before.over) seen.push("over");
    before = now;
  });
  return { show, ask, read, seen };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const land = (show: EndingShow, tv = false): number => {
  show.begin(Date.now(), tv);
  return Date.now();
};

describe("on a screen that saw the last letter land", () => {
  it("the letters settle, the ending plays one round, and then it is gone and the finish goes on", async () => {
    const { show, seen, read } = room();
    const landed = land(show);
    await pass(SETTLE_MS - 20);
    expect(show.view().shows).toBe("nothing");
    await pass(40);
    expect(show.view()).toMatchObject({
      shows: "playing",
      again: false,
      over: null,
    });
    await pass(1200);
    expect(show.view()).toMatchObject({ shows: "playing", over: null });
    await pass(TAIL_MS + 50);
    expect(seen).toEqual(["playing", "nothing", "over"]);
    const over = show.view().over! - landed;
    expect(over).toBeGreaterThanOrEqual(SETTLE_MS + 1200 + TAIL_MS);
    expect(over).toBeLessThan(SETTLE_MS + 1200 + TAIL_MS + 60);
    expect(read.mock.calls).toEqual([[HASH]]);
    // It says to repeat for ever, and never does.
    await pass(60_000);
    expect(seen).toHaveLength(3);
    expect([...laid.values()]).toEqual([12]);
  });

  it("with no ending the finish goes on at once, and counts from the last letter as before", async () => {
    const { show, seen, read } = room({
      answer: () => Response.json({}, { status: 404 }),
    });
    const landed = land(show);
    await pass(25);
    expect(show.view()).toMatchObject({ over: landed, span: 0, known: false });
    expect(read).not.toHaveBeenCalled();
    expect(seen).toEqual(["over"]);
  });

  it("does not wait past LATE_MS: the finish goes on without it, and it can still be asked for", async () => {
    const { show, seen } = room({ reads: 4000 });
    const landed = land(show);
    await pass(LATE_MS - 10);
    expect(show.view().over).toBeNull();
    await pass(20);
    expect(show.view()).toMatchObject({
      over: landed + LATE_MS,
      shows: "nothing",
    });
    await pass(4000);
    expect(seen).toEqual(["over"]);
    expect(show.view().replays).toBe(true);
    show.replay();
    await pass(30);
    expect(show.view()).toMatchObject({ shows: "playing", again: true });
  });

  it("waits no longer for the answer than for the pictures", async () => {
    const { show, seen } = room({ asks: 60_000 });
    land(show);
    await pass(LATE_MS + 10);
    expect(seen).toEqual(["over"]);
  });

  it("can be skipped from its first moment, and the finish goes on then", async () => {
    const { show, seen } = room();
    land(show);
    await pass(SETTLE_MS + 100);
    show.skip();
    expect(show.view()).toMatchObject({ shows: "nothing", over: Date.now() });
    await pass(50);
    expect(seen).toEqual(["playing", "nothing", "over"]);
  });

  it("a round over fifteen seconds is cut there, by a fade into its last frame", async () => {
    const { show, seen } = room({ picture: moving(100, 20) });
    const landed = land(show);
    await pass(SETTLE_MS + CUT_MS - 200);
    const [piece] = show.view().pieces;
    // The last frame is ready before it is needed.
    expect(piece!.hasLast).toBe(true);
    await pass(200 + 600 + TAIL_MS + 60);
    expect(seen.at(-1)).toBe("over");
    expect(show.view().over! - landed).toBeLessThan(SETTLE_MS + CUT_MS + 1400);
  });

  it("with less motion the last picture alone is held, then the finish goes on", async () => {
    const { show, seen } = room();
    show.want({ plain: false, reduced: true });
    land(show);
    await pass(SETTLE_MS + 30);
    expect(show.view().shows).toBe("playing");
    expect(show.view().pieces[0]!.hasLast).toBe(true);
    await pass(STILL_MS);
    expect(seen).toEqual(["playing", "nothing", "over"]);
    // Asked for again it is held again, and nothing moves.
    show.replay();
    await pass(30);
    expect(show.view()).toMatchObject({ shows: "playing", again: true });
    await pass(STILL_MS - 60);
    expect(show.view().shows).toBe("playing");
    await pass(60);
    expect(show.view()).toMatchObject({ shows: "nothing", again: false });
  });

  it("one that never moves is held as it is, and held again when it is asked for", async () => {
    const { show, seen } = room({ picture: moving(1, 0) });
    land(show);
    await pass(SETTLE_MS + STILL_MS + 40);
    expect(seen).toEqual(["playing", "nothing", "over"]);
    show.replay();
    await pass(STILL_MS - 30);
    expect(show.view()).toMatchObject({ shows: "playing", again: true });
    await pass(60);
    expect(show.view().shows).toBe("nothing");
  });

  it("a page that draws no frames, being hidden, still lets the finish go on", async () => {
    const { show } = room();
    vi.stubGlobal("requestAnimationFrame", () => 0);
    land(show);
    await pass(SETTLE_MS + 1200 + 1500 + 50);
    expect(show.view()).toMatchObject({ over: expect.any(Number) });
    expect(show.view().shows).toBe("nothing");
    vi.unstubAllGlobals();
  });

  it("a picture that does not come, or is none, is no ending", async () => {
    for (const picture of [new Uint8Array(0), new Uint8Array([1, 2, 3])]) {
      const { show, seen } = room({ picture });
      const landed = land(show);
      await pass(LATE_MS + 10);
      expect(seen).toEqual(["over"]);
      expect(show.view()).toMatchObject({ over: landed, pieces: [] });
    }
  });

  it("gives up on an answer or a picture that never comes, so that whoever counts from it can go on", async () => {
    for (const slow of [{ asks: 1e9 }, { reads: 1e9 }]) {
      const { show } = room(slow);
      land(show, true);
      expect(show.view().span).toBeNull();
      await pass(70_000);
      expect(show.view().span).toBe(0);
    }
  });

  it("asks again when the line drops, and not when it is told there is none", async () => {
    let times = 0;
    const { show, ask } = room({
      answer: () =>
        (times += 1) < 2
          ? new Response(null, { status: 503 })
          : Response.json({ art: [LAYER] }),
    });
    land(show);
    await pass(5000);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(show.view().known).toBe(true);
  });
});

describe("an ending with a sound of its own", () => {
  it("says so as it plays, and the finish still knows when it goes on", async () => {
    const { show } = room();
    show.begin(Date.now(), false);
    await vi.advanceTimersByTimeAsync(SETTLE_MS + 100);
    expect(show.view()).toMatchObject({ shows: "playing", heard: false });
    show.sounds();
    show.skip();
    expect(show.view()).toMatchObject({ shows: "nothing", heard: true });
    expect(show.view().over).not.toBeNull();
  });

  it("is never one of pictures alone: nothing was heard, and the finish has its piece", async () => {
    const { show } = room();
    show.begin(Date.now(), false);
    await vi.runAllTimersAsync();
    expect(show.view().over).not.toBeNull();
    expect(show.view().heard).toBe(false);
  });
});

describe("on a screen that opened the room afterwards", () => {
  it("shows nothing by itself and reads no picture; asked for, it plays once and goes", async () => {
    const { show, seen, ask, read } = room();
    show.begin(null, false);
    show.begin(null, false);
    await pass(5000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(read).not.toHaveBeenCalled();
    expect(seen).toEqual([]);
    expect(show.view()).toMatchObject({ known: true, replays: true });
    show.replay();
    // A second press while its pictures come is the same one.
    show.replay();
    await pass(40);
    expect(show.view()).toMatchObject({ shows: "playing", again: true });
    await pass(1200);
    expect(show.view().shows).toBe("playing");
    // Its last picture is seen before the board comes back.
    await pass(STILL_MS);
    expect(show.view()).toMatchObject({ shows: "nothing", again: false });
    expect(seen).toEqual(["playing", "nothing"]);
    expect(read).toHaveBeenCalledTimes(1);
    show.replay();
    await pass(40);
    expect(show.view().shows).toBe("playing");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("one that is skipped, or whose board shows something else, is gone at once", async () => {
    for (const way of ["skip", "aside"] as const) {
      const { show } = room();
      show.begin(null, false);
      await pass(100);
      show.replay();
      await pass(300);
      show[way]();
      expect(show.view()).toMatchObject({ shows: "nothing", again: false });
      // What was to end the first does not end the next.
      show.replay();
      await pass(1100);
      expect(show.view().shows).toBe("playing");
    }
  });

  it("is no longer offered once its pictures turn out not to come", async () => {
    const { show, seen } = room({ picture: new Uint8Array([1, 2, 3]) });
    show.begin(null, false);
    await pass(100);
    show.replay();
    await pass(100);
    expect(seen).toEqual([]);
    expect(show.view().replays).toBe(false);
  });

  it("layers this page does not know are passed over", async () => {
    const { show, read } = room({
      answer: () =>
        Response.json({
          art: [{ kit: "confetti", frame: LAYER.frame }, null, LAYER],
        }),
    });
    show.begin(null, false);
    await pass(100);
    show.replay();
    await pass(100);
    expect(read.mock.calls).toEqual([[HASH]]);
  });
});

describe("Plain grid", () => {
  it("reads no picture, shows nothing and keeps nobody waiting", async () => {
    const { show, seen, read } = room();
    show.want({ plain: true, reduced: false });
    const landed = land(show);
    expect(show.view().over).toBe(landed);
    await pass(5000);
    expect(seen).toEqual(["over"]);
    expect(read).not.toHaveBeenCalled();
    expect(show.view().span).toBe(0);
    // The switch is still there to turn off, and then it can be asked for.
    expect(show.view()).toMatchObject({ known: true, replays: false });
    show.want({ plain: false, reduced: false });
    expect(show.view().replays).toBe(true);
    show.replay();
    await pass(100);
    expect(show.view().shows).toBe("playing");
    show.want({ plain: true, reduced: false });
    expect(show.view()).toMatchObject({ shows: "nothing", replays: false });
  });
});

describe("in a room with a TV, how long the whole ending takes there", () => {
  it("is known whether or not this page plays it", async () => {
    for (const wants of [
      { plain: false, reduced: false },
      { plain: false, reduced: true },
      { plain: true, reduced: false },
    ]) {
      const { show } = room();
      show.want(wants);
      land(show, true);
      expect(show.view().span).toBeNull();
      await pass(100);
      // At the latest a TV may start, until this page has started with it.
      expect(show.view().span).toBe(LATE_MS + 1200 + TAIL_MS);
    }
  });

  it("is not cut short by a skip", async () => {
    const { show } = room();
    land(show, true);
    await pass(SETTLE_MS + 50);
    const { span } = show.view();
    expect(span).toBeGreaterThanOrEqual(SETTLE_MS + 1200 + TAIL_MS);
    show.skip();
    await pass(10);
    expect(show.view().span).toBe(span);
  });
});

/** A square that grows for a second, and is held for half of one. */
const STRIP = {
  things: [
    {
      id: "a",
      drawing: {
        box: [0, 0, 1, 1],
        paths: ["M0 0 L1 0 L1 1 Z"],
        marks: [{ path: 0, size: [1, 2] }],
      },
    },
  ],
  boards: [
    {
      things: {
        a: {
          shown: 1,
          frame: { x: 0, y: 0, w: 1, h: 1 },
          colors: { day: ["#14657a"], night: ["#0f4b60"] },
        },
      },
    },
    { ms: 1000, hold: 500, things: { a: { state: 1, alt: "A river" } } },
  ],
};
const ofBoards = (strip: unknown = STRIP) => ({
  answer: () => Response.json({ art: [], strip }),
});

describe("a strip of boards", () => {
  it("plays from the last letter on with nothing more to fetch, and goes when the last board's hold is over", async () => {
    const { show, seen, read } = room(ofBoards());
    const landed = land(show);
    await pass(SETTLE_MS - 20);
    expect(show.view()).toMatchObject({ shows: "nothing", known: true });
    expect(show.view().strip).not.toBeNull();
    await pass(40);
    expect(show.view().shows).toBe("playing");
    await pass(500);
    expect(show.view().strip!.ms).toBeGreaterThan(450);
    expect(show.view().strip!.ms).toBeLessThan(560);
    await pass(950);
    expect(show.view()).toMatchObject({ shows: "playing", over: null });
    await pass(80);
    expect(seen).toEqual(["playing", "nothing", "over"]);
    expect(show.view().over! - landed).toBeLessThan(SETTLE_MS + 1500 + 60);
    expect(read).not.toHaveBeenCalled();
  });

  it("where it passes the grid, the board comes back to its place before the finish", async () => {
    const tall = structuredClone(STRIP);
    tall.boards[0]!.things.a.frame = { x: 0, y: -3, w: 1, h: 4 } as never;
    const { show } = room(ofBoards(tall));
    land(show);
    await pass(SETTLE_MS + 1500 + BACK_MS - 40);
    expect(show.view().shows).toBe("playing");
    await pass(100);
    expect(show.view().shows).toBe("nothing");
    expect(show.view().span).toBe(SETTLE_MS + 1500 + BACK_MS);
  });

  it("a phone in a room with a TV knows from the answer how long it will be", async () => {
    const { show } = room(ofBoards());
    show.want({ plain: true, reduced: false });
    land(show, true);
    await pass(40);
    expect(show.view()).toMatchObject({
      shows: "nothing",
      span: LATE_MS + 1500,
    });
  });

  it("with less motion it is the last board, held a moment, and its clock does not run", async () => {
    const { show, seen } = room(ofBoards());
    show.want({ plain: false, reduced: true });
    land(show);
    await pass(SETTLE_MS + 30);
    expect(show.view()).toMatchObject({ shows: "playing" });
    expect(show.view().strip!.ms).toBe(1500);
    await pass(STILL_MS - 60);
    expect(seen).toEqual(["playing"]);
    await pass(60);
    expect(seen).toEqual(["playing", "nothing", "over"]);
  });

  it("is skipped from its first moment, and asked for again plays from its first board", async () => {
    const { show, seen } = room(ofBoards());
    land(show);
    await pass(SETTLE_MS + 700);
    show.skip();
    expect(seen).toEqual(["playing", "nothing", "over"]);
    show.replay();
    await pass(20);
    expect(show.view()).toMatchObject({ shows: "playing", again: true });
    expect(show.view().strip!.ms).toBeLessThan(40);
    await pass(1600);
    expect(show.view().shows).toBe("nothing");
  });

  it("one over a limit, or that cannot be read, is no ending: the finish goes on at once", async () => {
    for (const strip of [
      { ...STRIP, boards: Array.from({ length: 7 }, () => ({})) },
      { things: [], boards: [{}] },
      "a river",
    ]) {
      const { show, seen } = room(ofBoards(strip));
      const landed = land(show);
      await pass(60);
      expect(seen).toEqual(["over"]);
      expect(show.view()).toMatchObject({ over: landed, known: false });
    }
  });

  it("its pictures are fetched, and one that does not come is not drawn", async () => {
    const picture = { id: "b", picture: HASH };
    const { show, read } = room(
      ofBoards({ ...STRIP, things: [...STRIP.things, picture] }),
    );
    land(show);
    await pass(SETTLE_MS + 30);
    expect(read.mock.calls).toEqual([[HASH]]);
    expect(show.view().shows).toBe("playing");
    expect([...show.view().strip!.pictures.keys()]).toEqual(["b"]);
  });
});

const SHOW = {
  props: [],
  events: [
    { at: 0.2, for: 0.3, who: ["square 1 1"], eyes: 1, size: 1.5 },
    { at: 0.5, for: 0, sound: "bell", note: 84 },
  ],
  home: 1,
  still: 0.6,
};
const ofShow = (show: unknown = SHOW) => ({
  answer: () => Response.json({ art: [], show }),
});
/** From its first moment until every letter is back in its place. */
const WHOLE = 1900;

describe("a show on the board (PROTOCOL.md section 12, 'A show')", () => {
  it("plays from the last letter on with nothing more to fetch, and the finish comes as the last letter is back", async () => {
    const { show, seen, read } = room(ofShow());
    const landed = land(show);
    await pass(SETTLE_MS - 20);
    expect(show.view()).toMatchObject({ shows: "nothing", known: true });
    await pass(40);
    expect(show.view().shows).toBe("playing");
    await pass(WHOLE - 60);
    expect(show.view()).toMatchObject({ shows: "playing", over: null });
    await pass(80);
    expect(seen).toEqual(["playing", "nothing", "over"]);
    expect(show.view().staged!.ms).toBe(WHOLE);
    expect(show.view().over! - landed).toBeLessThan(SETTLE_MS + WHOLE + 60);
    expect(read).not.toHaveBeenCalled();
  });

  it("with less motion it is the one moment that the show names, held, and its clock does not run", async () => {
    const { show, seen } = room(ofShow());
    show.want({ plain: false, reduced: true });
    land(show);
    await pass(SETTLE_MS + 30);
    expect(show.view().staged).toMatchObject({ ms: 600, held: true });
    await pass(STILL_MS - 60);
    expect(show.view().staged!.ms).toBe(600);
    expect(seen).toEqual(["playing"]);
    await pass(60);
    expect(seen).toEqual(["playing", "nothing", "over"]);
  });

  it("is skipped from its first moment, and asked for again plays from its first", async () => {
    const { show, seen } = room(ofShow());
    land(show);
    await pass(SETTLE_MS + 700);
    show.skip();
    expect(seen).toEqual(["playing", "nothing", "over"]);
    expect(show.view().staged!.done).toBe(false);
    show.replay();
    await pass(20);
    expect(show.view()).toMatchObject({ shows: "playing", again: true });
    expect(show.view().staged!.ms).toBeLessThan(40);
  });

  it("a phone in a room with a TV knows from the answer how long it will be", async () => {
    const { show } = room(ofShow());
    show.want({ plain: true, reduced: false });
    land(show, true);
    await pass(40);
    expect(show.view()).toMatchObject({
      shows: "nothing",
      span: LATE_MS + WHOLE,
    });
  });

  it("one that cannot be read is no ending, and the finish goes on at once", async () => {
    for (const one of [null, "a show", []]) {
      const { show, seen } = room(ofShow(one));
      land(show);
      await pass(60);
      expect(seen).toEqual(["over"]);
      expect(show.view()).toMatchObject({ known: false, replays: false });
    }
  });

  it("one that is not ready at the last letter is asked for once, and is there for whoever opens the room later", async () => {
    let isMade = false;
    const answer = () =>
      isMade
        ? Response.json({ art: [], show: SHOW })
        : Response.json({}, { status: 404 });
    const first = room({ answer });
    land(first.show);
    await pass(60);
    expect(first.seen).toEqual(["over"]);
    await pass(60_000);
    expect(first.ask).toHaveBeenCalledTimes(1);
    expect(first.show.view()).toMatchObject({ known: false, replays: false });
    isMade = true;
    const later = room({ answer });
    later.show.begin(null, false);
    await pass(60);
    expect(later.show.view()).toMatchObject({
      shows: "nothing",
      known: true,
      replays: true,
    });
  });
});
