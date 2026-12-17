// The Metronome clock, ported from iOS (apps/ios/Sources/CrossyUI/EndgameClock.swift and its
// tests; ENDGAME-SURFACE.md sections 2.3, 2.5, 2.6 and 7). Synthetic logs only.
import { describe, expect, it } from "vitest";
import { buildPlayLog } from "./playLog";
import { logRows } from "./logRows";
import type { GridWord, LogRow } from "./logRows";
import type { RenderedPick } from "./sentences";
import type { FinishedRow, Keystroke } from "./wire";
import { Feed, NUMBERS, Timeline, stampText } from "./clock";

interface Built {
  log: ReturnType<typeof buildPlayLog>;
  rows: LogRow[];
}

/** `count` keystrokes `spacing` apart, `gapSeconds` more after every `gapEvery`th; a word row
 * every five keystrokes, an opening at the first, a finish at the last, a run pick at each of
 * `picksAt` (a keystroke index). */
function synthetic(
  count: number,
  spacing: number,
  opts: {
    gapEvery?: number;
    gapSeconds?: number;
    picksAt?: number[];
    text?: string;
  } = {},
): Built {
  const {
    gapEvery = 0,
    gapSeconds = 0,
    picksAt = [],
    text = "Ana and Bo placed twelve squares in a run of a minute.",
  } = opts;
  const events: Keystroke[] = [];
  let t = 2;
  for (let k = 0; k < count; k++) {
    if (k > 0) t += spacing;
    if (gapEvery > 0 && k > 0 && k % gapEvery === 0) t += gapSeconds;
    events.push({
      cell: k,
      userId: k % 3 === 0 ? "a" : "b",
      value: "A",
      atSeconds: t,
      correct: true,
      first: true,
    });
  }
  const words = new Map<string, GridWord>();
  const finished: FinishedRow[] = [];
  for (let w = 4; w < count; w += 5) {
    const number = Math.floor(w / 5) + 1;
    words.set(`${number}-across`, {
      number,
      direction: "across",
      cells: [w - 4, w - 3, w - 2, w - 1, w],
    });
    finished.push({ event: w, clues: [{ number, direction: "across" }] });
  }
  const log = buildPlayLog({ durationSeconds: t, events, rows: finished });
  const pick = (slot: string, k: number, said: string): RenderedPick => {
    const at = (events[k] as Keystroke).atSeconds;
    return {
      pick: {
        slot,
        kind: slot,
        atSeconds: at,
        playFromSeconds: Math.max(0, at - 20),
        cells: [(events[k] as Keystroke).cell],
        sentences: [],
      },
      parts: [],
      text: said,
      clues: [],
    };
  };
  const picks = [
    pick("opening", 0, "Ana put the first letter in at the top left corner."),
    ...picksAt.map((k) => pick("run", k, text)),
    pick("finish", count - 1, "Bo finished it with the last square."),
  ];
  return { log, rows: logRows(log, finished, picks, words) };
}

const lands = (tl: Timeline, count: number): number[] =>
  Array.from({ length: count }, (_, i) => tl.uFirst(i + 1));

const runs = (b: Built, tl: Timeline) =>
  tl.captions.filter((c) => {
    const row = b.rows[c.row];
    return row?.kind === "pick" && row.pick.pick.slot === "run";
  });

describe("the Metronome clock (ENDGAME-SURFACE.md 2.3)", () => {
  it("every keystroke takes the same step at KEY_RATE, the first after START", () => {
    const b = synthetic(372, 3);
    const tl = new Timeline(b.rows, b.log);
    const at = lands(tl, 372);
    expect(at[0]).toBeCloseTo(NUMBERS.start, 9);
    expect(tl.keyPlay).toBeCloseTo(372 / 8, 9);
    expect(tl.step).toBeCloseTo(1 / 8, 9);
    expect(tl.beats).toHaveLength(0);
    for (let k = 1; k < at.length; k++)
      expect((at[k] as number) - (at[k - 1] as number)).toBeCloseTo(1 / 8, 9);
  });

  it("a short solve is held to PLAY_FLOOR, a long one to PLAY_CEIL", () => {
    const short = synthetic(41, 1);
    const s = new Timeline(short.rows, short.log);
    expect(s.keyPlay).toBeCloseTo(12, 9);
    expect(s.step).toBeCloseTo(12 / 41, 9);
    const long = synthetic(1871, 5);
    const l = new Timeline(long.rows, long.log);
    expect(l.keyPlay).toBeCloseTo(75, 9);
    const at = lands(l, 1871);
    expect((at[100] as number) - (at[99] as number)).toBeCloseTo(75 / 1871, 9);
  });

  it("a gap of 45 s or more is one 0.4 s beat, stamped +M:SS for STAMP wall seconds", () => {
    const b = synthetic(372, 3, { gapEvery: 100, gapSeconds: 50 });
    const tl = new Timeline(b.rows, b.log);
    expect(tl.beats).toHaveLength(3);
    const at = lands(tl, 372);
    for (const beat of tl.beats) {
      const k = beat.pos;
      expect((at[k - 1] as number) - (at[k - 2] as number)).toBeCloseTo(
        NUMBERS.beat,
        9,
      );
      expect(beat.seconds).toBeCloseTo(53, 9);
      expect(tl.stamp(beat.u0 + 0.01)?.seconds).toBeCloseTo(53, 9);
      expect(tl.stamp(beat.u0 + NUMBERS.stamp - 0.01)).not.toBeNull();
      expect(tl.stamp(beat.u0 + NUMBERS.stamp + 0.01)).toBeNull();
    }
    expect(stampText(53)).toBe("+0:53");
    expect(stampText(160.9)).toBe("+2:40");
    expect(stampText(0.4)).toBe("+0:01");
  });

  it("a gap just under 45 s is an ordinary step", () => {
    const under = synthetic(372, 3, { gapEvery: 100, gapSeconds: 41.9 });
    expect(new Timeline(under.rows, under.log).beats).toHaveLength(0);
    const at = synthetic(372, 3, { gapEvery: 100, gapSeconds: 42 });
    expect(new Timeline(at.rows, at.log).beats).toHaveLength(3);
  });

  it("beats keep to BEAT_SHARE (10%), every one shrinking by the same factor", () => {
    const b = synthetic(1871, 5, { gapEvery: 30, gapSeconds: 400 });
    const tl = new Timeline(b.rows, b.log);
    expect(tl.beats).toHaveLength(62);
    const each = (NUMBERS.beatShare * tl.keyPlay) / 62;
    for (const beat of tl.beats)
      expect(beat.u1 - beat.u0).toBeCloseTo(Math.max(tl.step, each), 9);
  });

  it("an instant's caption appears on the frame its position is reached and lights its squares while it stands", () => {
    const b = synthetic(372, 3, { picksAt: [150] });
    const tl = new Timeline(b.rows, b.log);
    const run = runs(b, tl)[0]!;
    expect(run.pos).toBe(151);
    expect(run.at).toBeCloseTo(tl.uFirst(151), 9);
    expect(tl.caption(run.at)?.row).toBe(run.row);
    expect(tl.lit(run.at + 0.01)).toBe(run.row);
    expect(tl.lit(run.at + run.read - 0.01)).toBe(run.row);
    expect(tl.lit(run.at + run.read + 0.01)).toBe(-1);
    // The board keeps moving under it.
    expect(tl.pos(run.at + 1)).toBeGreaterThan(tl.pos(run.at) + 5);
  });

  it("a caption fades over FADE after its read; the last never fades", () => {
    const b = synthetic(372, 3, { picksAt: [150] });
    const tl = new Timeline(b.rows, b.log);
    const run = runs(b, tl)[0]!;
    const half = tl.caption(run.at + run.read + NUMBERS.fade / 2);
    expect(half?.opacity).toBeCloseTo(0.5, 6);
    expect(tl.caption(run.at + run.read + NUMBERS.fade + 0.01)).toBeNull();
    const last = tl.captions[tl.captions.length - 1]!;
    expect(tl.caption(tl.total)?.row).toBe(last.row);
    expect(tl.caption(last.at + last.read + 60)?.opacity).toBe(1);
  });

  it("speed scales keystrokes and beats, not the time a moment stands, and a resume keeps the caption's age", () => {
    const b = synthetic(372, 3, { picksAt: [150] });
    const one = new Timeline(b.rows, b.log, NUMBERS, 1);
    const two = new Timeline(b.rows, b.log, NUMBERS, 2);
    expect(one.wall(one.step)).toBeCloseTo(2 * two.wall(two.step), 9);
    const run1 = runs(b, one)[0]!;
    const run2 = runs(b, two)[0]!;
    expect(run1.read).toBeCloseTo(run2.read, 9);
    // Resume at 2x half a second into the caption: it has 0.5 wall seconds of age.
    const state = one.state(run1.at + 0.5);
    const resumed = new Timeline(b.rows, b.log, NUMBERS, 2, state);
    const up = resumed.caption(resumed.resumedAt);
    expect(up?.row).toBe(run1.row);
    expect(up?.age).toBeCloseTo(0.5, 6);
    expect(resumed.pos(resumed.resumedAt)).toBeCloseTo(state.pos, 6);
  });

  it("speed rebuilds a play from where it stands, the caption up keeping its age", () => {
    // The second is due while the first is read, and waits for it.
    const b = synthetic(372, 3, { picksAt: [150, 180] });
    const one = new Timeline(b.rows, b.log, NUMBERS, 1);
    const [, second] = runs(b, one);
    expect(second!.live).toBe(true);
    const state = one.state(second!.at + 0.4);
    const two = new Timeline(b.rows, b.log, NUMBERS, 2, state);
    expect(two.caption(two.resumedAt)?.row).toBe(second!.row);
    expect(two.caption(two.resumedAt)?.age).toBeCloseTo(0.4, 6);
  });

  it("rows arrive in one ROW_GLIDE, ease-out, ending as the board reaches them", () => {
    const b = synthetic(372, 3, { picksAt: [150] });
    const tl = new Timeline(b.rows, b.log);
    const feed = new Feed(
      tl,
      b.rows.map((_, i) => i),
      NUMBERS.rowGlide,
    );
    const i = 10;
    const a = tl.arrivals[i]!;
    expect(feed.y(a)).toBeCloseTo(i, 6);
    expect(feed.heading(a)).toBe(i);
    // Before its glide, the log rests on the row before.
    expect(feed.y(a - NUMBERS.rowGlide - 1e-6)).toBeLessThanOrEqual(
      i - 1 + 1e-6,
    );
  });
});

describe("a pick this build cannot say (vectors/endgame/log-rows.json)", () => {
  /** The `n`th run pick unsaid: its row kept, its words gone, as `unsaid` leaves it. */
  const silence = (b: Built, n: number): Built => {
    let seen = -1;
    return {
      ...b,
      rows: b.rows.map((r) => {
        if (r.kind !== "pick" || r.pick.pick.slot !== "run") return r;
        seen += 1;
        return seen === n
          ? { ...r, pick: { ...r.pick, parts: [], text: "", clues: [] } }
          : r;
      }),
    };
  };
  const without = (b: Built, row: number): Built => ({
    ...b,
    rows: b.rows.filter((_, i) => i !== row),
  });

  it("is no caption and moves nothing: the board plays as if the row were not there", () => {
    const b = silence(synthetic(372, 3, { picksAt: [150, 151, 152] }), 1);
    const row = b.rows.findIndex(
      (r) => r.kind === "pick" && r.pick.text === "",
    );
    const tl = new Timeline(b.rows, b.log);
    const bare = new Timeline(without(b, row).rows, b.log);
    expect(tl.captions.map((c) => c.row)).not.toContain(row);
    expect(tl.captions).toHaveLength(bare.captions.length);
    // The same captions at the same times, though the rows after it sit one index later.
    const times = (t: Timeline) =>
      t.captions.map(({ at, light }) => [at, light]);
    expect(times(tl)).toEqual(times(bare));
    expect(lands(tl, 372)).toEqual(lands(bare, 372));
  });

  it("lights its squares for STAND_MIN from the frame its row arrives, at any speed", () => {
    for (const speed of [1, 2]) {
      const b = silence(synthetic(372, 3, { picksAt: [150] }), 0);
      const row = b.rows.findIndex(
        (r) => r.kind === "pick" && r.pick.text === "",
      );
      const tl = new Timeline(b.rows, b.log, NUMBERS, speed);
      const at = tl.arrivals[row]!;
      expect(at).toBeCloseTo(tl.uFirst(tl.positions[row]!), 9);
      const light = NUMBERS.standMin * speed;
      expect(tl.litRows(at - 0.01)).not.toContain(row);
      expect(tl.litRows(at + 0.01)).toContain(row);
      expect(tl.litRows(at + light - 0.01)).toContain(row);
      expect(tl.litRows(at + light + 0.01)).not.toContain(row);
      // Nothing is up for it: no caption.
      for (let u = at; u < at + light; u += 0.1)
        expect(tl.caption(u)?.row).not.toBe(row);
    }
  });
});
