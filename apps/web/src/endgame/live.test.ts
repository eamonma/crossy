// A moment told while it happens (ENDGAME-SURFACE.md 2.8, "Called live"): where it opens, what
// its count follows, the squares it lights as it goes and the squares it puts right after.
// Synthetic logs only, read with the fields the wire already sends.
import { describe, expect, it } from "vitest";
import { liveOf, litAt, toldAt } from "./live";
import { buildPlayLog } from "./playLog";
import type { Keystroke, WirePick, WireSentence } from "./wire";

/** One keystroke a second from t = 1, each to its own square unless given. */
type Key = Partial<Keystroke> & { cell: number };
function logOf(keys: Key[], gapAfter: Record<number, number> = {}) {
  let t = 1;
  const events: Keystroke[] = keys.map((k, i) => {
    if (i > 0) t += 1 + (gapAfter[i - 1] ?? 0);
    return {
      userId: "a",
      value: "A",
      correct: true,
      first: true,
      atSeconds: t,
      ...k,
    };
  });
  return buildPlayLog({ durationSeconds: t, events, rows: [] });
}

const pick = (
  kind: string,
  at: number,
  playFrom: number,
  cells: number[],
  sentences: WireSentence[] = [],
): WirePick => ({
  slot: kind,
  kind,
  atSeconds: at,
  playFromSeconds: playFrom,
  cells,
  sentences,
});

/** Twenty keystrokes: person a places squares 100 to 103 at keystrokes 4, 6, 8 and 10; b types
 * squares 0 to 19 everywhere else. */
function runLog() {
  const keys: Key[] = [];
  let mine = 100;
  for (let i = 0; i < 20; i++)
    keys.push(
      [4, 6, 8, 10].includes(i)
        ? { cell: mine++, userId: "a" }
        : { cell: i, userId: "b" },
    );
  return logOf(keys);
}

describe("where a moment opens (2.8, called live)", () => {
  it("a run opens as its first placement lands, and its count follows each placement", () => {
    const log = runLog();
    const at = log.events[10]!.atSeconds;
    const live = liveOf(
      pick("run", at, log.events[4]!.atSeconds - 1, [100, 101, 102, 103]),
      log,
    );
    expect(live.open).toBe(5);
    expect(live.steps).toEqual([4, 6, 8, 10]);
    expect(live.fromSeconds).toBe(log.events[4]!.atSeconds);
    expect(live.quiet).toBe(false);
    expect(live.mend).toBeNull();
  });

  it("a silence opens as the quiet begins: on the keystroke before the one that breaks it", () => {
    const keys: Key[] = Array.from({ length: 12 }, (_, i) => ({ cell: i }));
    const log = logOf(keys, { 6: 300 });
    const at = log.events[7]!.atSeconds;
    const live = liveOf(pick("silence", at, at, [7]), log);
    expect(live.open).toBe(7);
    expect(live.quiet).toBe(true);
    expect(live.fromSeconds).toBe(log.events[6]!.atSeconds);
  });

  it("a stretch with no placement opens after the placement before it, and counts the letters typed", () => {
    const keys: Key[] = [
      { cell: 0 },
      { cell: 1 },
      { cell: 2, correct: false, first: false },
      { cell: 3, correct: false, first: false },
      { cell: 2, value: null, correct: false, first: false },
      { cell: 4, correct: false, first: false },
      { cell: 5 },
      { cell: 6 },
    ];
    const log = logOf(keys);
    const at = log.events[6]!.atSeconds;
    const live = liveOf(pick("no-placement", at, at - 2.5, [5]), log);
    expect(live.open).toBe(2);
    expect(live.fromSeconds).toBe(log.events[1]!.atSeconds);
    // Letters, not erasures.
    expect(live.steps).toEqual([2, 3, 5]);
  });

  it("a wrong letter opens when it was typed", () => {
    const keys: Key[] = [
      { cell: 0 },
      { cell: 9, value: "X", correct: false, first: false },
      { cell: 1 },
      { cell: 2 },
      { cell: 9, userId: "b" },
      { cell: 3 },
    ];
    const log = logOf(keys);
    const at = log.events[4]!.atSeconds;
    const live = liveOf(pick("wrong-letter", at, at - 2.5, [9]), log);
    expect(live.open).toBe(2);
    expect(live.fromSeconds).toBe(log.events[1]!.atSeconds);
  });

  it("writing over: the count follows the squares broken, and the mend is where every one stands right again", () => {
    const keys: Key[] = [
      { cell: 0 },
      { cell: 1 },
      { cell: 2 },
      { cell: 0, userId: "b", value: null, correct: false, first: false },
      { cell: 1, userId: "b", value: "Q", correct: false, first: false },
      { cell: 0, userId: "b", value: "Z", correct: false, first: false },
      { cell: 7 },
      { cell: 1, first: false },
      { cell: 8 },
      { cell: 0, first: false },
      { cell: 9 },
    ];
    const log = logOf(keys);
    const at = log.events[5]!.atSeconds;
    const live = liveOf(
      pick("written-over", at, log.events[3]!.atSeconds - 1, [0, 1]),
      log,
    );
    expect(live.open).toBe(4);
    // Distinct squares: the second write to square 0 adds nothing.
    expect(live.steps).toEqual([3, 4]);
    expect(live.mends).toEqual([7, 9]);
    expect(live.mend).toBe(10);
  });

  it("a check's marked squares are mended after it, and it opens where it closes", () => {
    const keys: Key[] = [
      { cell: 0 },
      { cell: 1, value: "X", correct: false, first: false },
      { cell: 2 },
      { cell: 3 },
      { cell: 1, first: true },
      { cell: 4 },
    ];
    const log = logOf(keys);
    const at = log.events[3]!.atSeconds;
    const live = liveOf(pick("check", at, at - 2.5, [1]), log);
    expect(live.open).toBe(4);
    expect(live.mends).toEqual([4]);
    expect(live.mend).toBe(5);
  });

  it("an instant opens where it closes: the opening, the finish, a vote, a break, a kind this build has never heard of", () => {
    const log = runLog();
    for (const kind of [
      "first-letter",
      "last-square",
      "vote",
      "break",
      "traded",
      "brand-new",
    ]) {
      const at = log.events[12]!.atSeconds;
      const live = liveOf(pick(kind, at, at - 2.5, [12]), log);
      expect(live.open).toBe(13);
      expect(live.steps).toEqual([]);
      expect(live.mend).toBeNull();
    }
  });

  it("a mend that never completes is no mend", () => {
    const keys: Key[] = [
      { cell: 0 },
      { cell: 0, userId: "b", value: null, correct: false, first: false },
      { cell: 0, userId: "b", value: "Z", correct: false, first: false },
      { cell: 5 },
    ];
    const log = logOf(keys);
    const at = log.events[2]!.atSeconds;
    const live = liveOf(pick("written-over", at, 0, [0]), log);
    expect(live.mend).toBeNull();
    expect(live.mends).toEqual([]);
  });
});

describe("what a moment says while it happens (2.8, called live)", () => {
  const log = runLog();
  const at = log.events[10]!.atSeconds;
  const from = log.events[4]!.atSeconds;
  const run = pick(
    "run",
    at,
    from - 1,
    [100, 101, 102, 103],
    [
      {
        key: "run.placed",
        args: {
          user: { user: "a" },
          count: { count: 4 },
          span: { duration: at - from },
        },
      },
      { key: "run.finished", args: { count: { count: 2 } } },
    ],
  );
  const live = liveOf(run, log);
  const close = 11;
  const argsOf = (p: WirePick, i = 0) => p.sentences[i]?.args;

  it("ticks its count up as the squares land, and its span with the solve clock, its first sentence alone", () => {
    const told = toldAt(run, live, close, 7.2, log);
    expect(told.sentences).toHaveLength(1);
    expect(argsOf(told)).toEqual({
      user: { user: "a" },
      count: { count: 2 },
      span: { duration: log.toSeconds(7.2) - from },
    });
  });

  it("never counts under one or over what was sent", () => {
    expect(argsOf(toldAt(run, live, close, live.open, log))?.["count"]).toEqual(
      {
        count: 1,
      },
    );
    // The fourth placement lands at 11, where the run is over.
    expect(argsOf(toldAt(run, live, close, 10.99, log))?.["count"]).toEqual({
      count: 3,
    });
    const said = {
      ...run,
      sentences: [
        {
          key: "run.placed",
          args: { ...run.sentences[0]!.args, count: { count: 2 } },
        },
      ],
    };
    expect(argsOf(toldAt(said, live, close, 10.5, log))?.["count"]).toEqual({
      count: 2,
    });
  });

  it("says what was sent, whole, once its event is over", () => {
    expect(toldAt(run, live, close, close, log)).toBe(run);
    expect(toldAt(run, live, close, close + 3, log)).toBe(run);
  });

  it("holds a sentence about the mend until the squares stand right again", () => {
    const keys: Key[] = [
      { cell: 0 },
      { cell: 1 },
      { cell: 0, userId: "b", value: null, correct: false, first: false },
      { cell: 1, userId: "b", value: "Q", correct: false, first: false },
      { cell: 7 },
      { cell: 1, first: false },
      { cell: 0, first: false },
      { cell: 9 },
    ];
    const l = logOf(keys);
    const over = pick(
      "written-over",
      l.events[3]!.atSeconds,
      0,
      [0, 1],
      [
        {
          key: "writtenOver.squares",
          args: { user: { user: "b" }, count: { count: 2 } },
        },
        {
          key: "writtenOver.rightAgain",
          args: { count: { count: 2 }, span: { duration: 3 } },
        },
      ],
    );
    const lv = liveOf(over, l);
    expect(lv.mend).toBe(7);
    expect(toldAt(over, lv, 4, 5, l).sentences.map((s) => s.key)).toEqual([
      "writtenOver.squares",
    ]);
    expect(toldAt(over, lv, 4, 7, l)).toBe(over);
  });

  it("a silence counts the quiet as it passes", () => {
    const keys: Key[] = Array.from({ length: 12 }, (_, i) => ({ cell: i }));
    const l = logOf(keys, { 6: 300 });
    const quietAt = l.events[7]!.atSeconds;
    const gap = quietAt - l.events[6]!.atSeconds;
    const silence = pick(
      "silence",
      quietAt,
      quietAt,
      [7],
      [
        { key: "silence.gap", args: { span: { duration: gap } } },
        {
          key: "silence.next",
          args: {
            user: { user: "a" },
            clue: { clue: { number: 1, direction: "across" } },
          },
        },
      ],
    );
    const lv = liveOf(silence, l);
    // Counted ahead of the rest, easing out: a quarter of the way through the count it has
    // passed half the quiet, and from QUIET_COUNT of the rest it stands still on the whole of it.
    const early = toldAt(silence, lv, 8, 7.15, l);
    expect(early.sentences).toHaveLength(1);
    const span = (p: WirePick) =>
      (p.sentences[0]!.args["span"] as { duration: number }).duration;
    expect(span(early)).toBeCloseTo(gap * (1 - 0.75 ** 3), 6);
    expect(span(toldAt(silence, lv, 8, 7.61, l))).toBe(gap);
    expect(span(toldAt(silence, lv, 8, 7.95, l))).toBe(gap);
  });

  it("version 3's lines count as version 2's do: quiet, the drought and wiped", () => {
    const keys: Key[] = Array.from({ length: 12 }, (_, i) => ({ cell: i }));
    const l = logOf(keys, { 6: 300 });
    const quietAt = l.events[7]!.atSeconds;
    const gap = quietAt - l.events[6]!.atSeconds;
    const quiet = pick(
      "silence",
      quietAt,
      quietAt,
      [7],
      [{ key: "quiet.gap", args: { span: { duration: gap } } }],
    );
    const told = toldAt(quiet, liveOf(quiet, l), 8, 7.15, l);
    expect(
      (told.sentences[0]!.args["span"] as { duration: number }).duration,
    ).toBeLessThan(gap);

    const wiped = pick(
      "written-over",
      at,
      from - 1,
      [100, 101, 102, 103],
      [
        {
          key: "wiped.squares",
          args: { user: { user: "a" }, count: { count: 4 } },
        },
        { key: "wiped.back", args: { span: { duration: 9 } } },
      ],
    );
    // Counted by its steps as a run is: the same squares, read as written over.
    const lv = { ...live, mend: 14 };
    expect(
      toldAt(wiped, lv, close, 7.2, log).sentences[0]!.args["count"],
    ).toEqual({ count: 2 });
    // "Back in" waits for the squares to stand right again.
    expect(
      toldAt(wiped, lv, close, 12, log).sentences.map((s) => s.key),
    ).toEqual(["wiped.squares"]);
    expect(toldAt(wiped, lv, close, 14, log)).toBe(wiped);
  });
});

describe("the squares a moment lights as it happens", () => {
  it("a run lights the squares placed so far, then all of them", () => {
    const log = runLog();
    const at = log.events[10]!.atSeconds;
    const cells = [100, 101, 102, 103];
    const live = liveOf(pick("run", at, 0, cells), log);
    expect(litAt(cells, live, 11, 5)).toEqual([100]);
    expect(litAt(cells, live, 11, 9)).toEqual([100, 101, 102]);
    expect(litAt(cells, live, 11, 11)).toEqual(cells);
  });

  it("an instant lights all its squares at once", () => {
    const log = runLog();
    const at = log.events[12]!.atSeconds;
    const live = liveOf(pick("first-letter", at, 0, [12]), log);
    expect(litAt([12], live, 13, 13)).toEqual([12]);
  });
});
