// Moments in play (ENDGAME-SURFACE.md 2.8): a moment plays only when play crosses its start; the
// end belongs to the finish; a moment stands for the screen's time; one is up at a time; and a
// moment is told while it happens. Synthetic logs only.
import { describe, expect, it } from "vitest";
import { NUMBERS, Timeline } from "./clock";
import type { ClockNumbers } from "./clock";
import { buildPlayLog } from "./playLog";
import { logRows } from "./logRows";
import type { LogRow } from "./logRows";
import type { RenderedPick } from "./sentences";
import type { Keystroke } from "./wire";

interface PickSpec {
  kind: string;
  /** Version 3's tier: a beat, or full when absent. */
  tier?: "beat";
  /** The keystroke the moment lands on. */
  at: number;
  /** Its squares; by default the landing keystroke's. */
  cells?: number[];
  /** Where its lead-in starts, as a keystroke; by default its own. */
  from?: number;
  words?: number;
  said?: boolean;
}

/** `count` keystrokes a second apart, each to its own square (square i at keystroke i), with
 * `gaps` seconds more before the keystrokes given; an opening at the first, a finish at the
 * last, and `picks` between. `edit` may rewrite keystrokes before the log is built. */
function room(
  count: number,
  picks: PickSpec[],
  opts: {
    gaps?: Record<number, number>;
    edit?: (events: Keystroke[]) => void;
  } = {},
): { rows: LogRow[]; log: ReturnType<typeof buildPlayLog> } {
  const events: Keystroke[] = [];
  let t = 2;
  for (let k = 0; k < count; k++) {
    if (k > 0) t += 1 + (opts.gaps?.[k] ?? 0);
    events.push({
      cell: k,
      userId: k % 2 === 0 ? "a" : "b",
      value: "A",
      atSeconds: t,
      correct: true,
      first: true,
    });
  }
  opts.edit?.(events);
  const log = buildPlayLog({ durationSeconds: t, events, rows: [] });
  const make = (s: PickSpec): RenderedPick => {
    const at = events[s.at]!.atSeconds;
    const text =
      s.said === false
        ? ""
        : Array.from({ length: s.words ?? 6 }, () => "word").join(" ");
    return {
      pick: {
        slot: s.kind,
        kind: s.kind,
        atSeconds: at,
        playFromSeconds: events[s.from ?? s.at]!.atSeconds,
        cells: s.cells ?? [events[s.at]!.cell],
        sentences: [],
        ...(s.tier === undefined ? {} : { tier: s.tier }),
      },
      parts: [],
      text,
      clues: [],
    };
  };
  const all = [
    make({ kind: "first-letter", at: 0 }),
    ...picks.map(make),
    make({ kind: "last-square", at: count - 1 }),
  ];
  return { rows: logRows(log, [], all, new Map()), log };
}

const rowOf = (rows: LogRow[], kind: string, n = 0): number => {
  let seen = -1;
  return rows.findIndex(
    (r) => r.kind === "pick" && r.pick.pick.kind === kind && ++seen === n,
  );
};

/** Every play second from `u0` to the end, 20 a second. */
const sweep = (tl: Timeline, u0 = 0): number[] => {
  const out: number[] = [];
  for (let u = u0; u <= tl.total + 1e-9; u += 0.05) out.push(u);
  return out;
};

const shows = (tl: Timeline, row: number, u0 = 0): boolean =>
  sweep(tl, u0).some(
    (u) => tl.caption(u)?.row === row || tl.litRows(u).includes(row),
  );

const from = (pos: number) => ({ pos, caption: null, stamp: null });

describe("rewind: a moment plays only when play crosses its start (2.8)", () => {
  const b = room(372, [{ kind: "traded", at: 150 }]);
  const row = rowOf(b.rows, "traded");

  it("a play that starts after a moment's start shows nothing for it, at any distance past it", () => {
    for (const pos of [151.2, 152, 160, 200, 300]) {
      const tl = new Timeline(b.rows, b.log, NUMBERS, 1, from(pos));
      expect(shows(tl, row, tl.resumedAt)).toBe(false);
    }
  });

  it("a play that starts before a moment's start crosses it, so it plays", () => {
    for (const pos of [0, 100, 140, 150.5]) {
      const tl = new Timeline(b.rows, b.log, NUMBERS, 1, from(pos));
      expect(shows(tl, row, tl.resumedAt)).toBe(true);
    }
  });

  it("a play that starts exactly at a moment's start plays it", () => {
    const tl = new Timeline(b.rows, b.log, NUMBERS, 1, from(151));
    const c = tl.captions.find((k) => k.row === row)!;
    expect(c.live).toBe(true);
    expect(tl.caption(tl.resumedAt + 0.01)?.row).toBe(row);
  });

  it("landing inside a moment's stretch shows nothing for it", () => {
    const run = room(372, [
      { kind: "run", at: 160, cells: [150, 153, 156, 160], from: 149 },
    ]);
    const r = rowOf(run.rows, "run");
    const tl = new Timeline(run.rows, run.log, NUMBERS, 1, from(155));
    expect(shows(tl, r, tl.resumedAt)).toBe(false);
  });

  it("a moment with no sentence keeps the same rule", () => {
    const quiet = room(372, [{ kind: "traded", at: 150, said: false }]);
    const r = rowOf(quiet.rows, "traded");
    const after = new Timeline(quiet.rows, quiet.log, NUMBERS, 1, from(152));
    expect(shows(after, r, after.resumedAt)).toBe(false);
    const before = new Timeline(quiet.rows, quiet.log, NUMBERS, 1, from(140));
    expect(shows(before, r, before.resumedAt)).toBe(true);
  });

  it("a change of speed keeps a moment rewound past unplayed, and the caption up keeps its age", () => {
    const two = room(372, [
      { kind: "traded", at: 150 },
      { kind: "vote", at: 200 },
    ]);
    const passed = rowOf(two.rows, "traded");
    const vote = rowOf(two.rows, "vote");
    const one = new Timeline(two.rows, two.log, NUMBERS, 1, from(160));
    const v = one.captions.find((c) => c.row === vote)!;
    const state = one.state(v.at + 0.5);
    const fast = new Timeline(two.rows, two.log, NUMBERS, 2, state);
    expect(shows(fast, passed, fast.resumedAt)).toBe(false);
    expect(fast.caption(fast.resumedAt)?.row).toBe(vote);
    expect(fast.caption(fast.resumedAt)?.age).toBeCloseTo(0.5, 6);
  });
});

describe("a beat (ENDGAME.md section 5.8; ENDGAME-SURFACE.md 2.8)", () => {
  it("stands BEAT_STAND as an instant at its own moment, even when its kind is a stretch told live", () => {
    const b = room(372, [
      {
        kind: "run",
        tier: "beat",
        at: 160,
        cells: [150, 153, 156, 160],
        from: 149,
      },
    ]);
    const row = rowOf(b.rows, "run");
    const tl = new Timeline(b.rows, b.log);
    const c = tl.captions.find((k) => k.row === row)!;
    expect(NUMBERS.beatStand).toBeLessThan(NUMBERS.stand);
    expect(c.read).toBe(NUMBERS.beatStand);
    // It opens where it lands, not where the run began.
    expect(c.open).toBe(c.pos);
    expect(c.at).toBeCloseTo(tl.uFirst(c.pos), 9);
  });

  it("never slows the board: a silence told as a beat takes the ordinary beat, not QUIET_BEAT", () => {
    const told = room(200, [{ kind: "silence", at: 100 }], {
      gaps: { 100: 160 },
    });
    const beat = room(200, [{ kind: "silence", tier: "beat", at: 100 }], {
      gaps: { 100: 160 },
    });
    const plain = room(200, [], { gaps: { 100: 160 } });
    const total = (r: typeof plain): number =>
      new Timeline(r.rows, r.log).total;
    expect(total(told)).toBeGreaterThan(total(plain));
    expect(total(beat)).toBeCloseTo(total(plain), 9);
  });
});

describe("the end belongs to the finish (2.8)", () => {
  const count = 372;

  it("the end zone is the last 12 keystrokes or the last 4 s of play, whichever is longer", () => {
    const b = room(count, []);
    const tl = new Timeline(b.rows, b.log);
    expect(tl.zone).toBeCloseTo(
      Math.min(tl.uFirst(count - 12), tl.uFirst(count) - 4),
      9,
    );
  });

  it("no moment but the finish opens or stands in the end zone", () => {
    const picks = [300, 320, 340, 350, 360, 365, 370].map((at) => ({
      kind: "traded",
      at,
    }));
    for (const speed of [1, 2]) {
      const b = room(count, picks);
      const tl = new Timeline(b.rows, b.log, NUMBERS, speed);
      const finish = rowOf(b.rows, "last-square");
      for (const c of tl.captions)
        if (c.live && c.row !== finish)
          expect(c.at + c.light + NUMBERS.fade * speed).toBeLessThanOrEqual(
            tl.zone + 1e-9,
          );
      for (const u of sweep(tl, tl.zone + 1e-6)) {
        const up = tl.caption(u);
        if (up !== null) expect(up.row).toBe(finish);
      }
    }
  });

  it("a moment that cannot finish before the end zone keeps its row and is not shown live", () => {
    const b = room(count, [{ kind: "traded", at: 320 }]);
    const row = rowOf(b.rows, "traded");
    const tl = new Timeline(b.rows, b.log);
    expect(b.rows[row]?.kind).toBe("pick");
    expect(tl.arrivals[row]).toBeCloseTo(tl.uFirst(321), 9);
    expect(tl.captions.find((c) => c.row === row)?.live).toBe(false);
    expect(shows(tl, row)).toBe(false);
  });

  it("the finished board holds END_HOLD for the finish alone, at any speed", () => {
    for (const speed of [1, 2]) {
      const b = room(count, [{ kind: "traded", at: 360, words: 40 }]);
      const tl = new Timeline(b.rows, b.log, NUMBERS, speed);
      const finish = rowOf(b.rows, "last-square");
      expect(tl.wall(tl.total - tl.uFirst(count))).toBeCloseTo(
        NUMBERS.endHold,
        9,
      );
      expect(NUMBERS.endHold).toBe(2.5);
      expect(tl.caption(tl.uFirst(count))?.row).toBe(finish);
      expect(tl.caption(tl.total - 0.01)?.row).toBe(finish);
      expect(tl.litRows(tl.total - 0.01)).toEqual([finish]);
    }
  });
});

describe("a moment stands for the screen's time, not its words (2.8)", () => {
  it("every instant stands the screen's time, whatever its words", () => {
    const b = room(372, [
      { kind: "traded", at: 100, words: 3 },
      { kind: "vote", at: 200, words: 60 },
    ]);
    for (const stand of [2, 3]) {
      const n: ClockNumbers = { ...NUMBERS, stand };
      const tl = new Timeline(b.rows, b.log, n);
      const reads = tl.captions.map((c) => c.read);
      expect(new Set(reads.slice(0, -1))).toEqual(new Set([stand]));
    }
  });

  it("at least 1.6 s and at most 3.5 s", () => {
    const b = room(372, [{ kind: "traded", at: 100 }]);
    const row = rowOf(b.rows, "traded");
    const read = (stand: number) =>
      new Timeline(b.rows, b.log, { ...NUMBERS, stand }).captions.find(
        (c) => c.row === row,
      )!.read;
    expect(NUMBERS.standMin).toBe(1.6);
    expect(NUMBERS.standMax).toBe(3.5);
    expect(read(9)).toBe(3.5);
    expect(read(0.5)).toBe(1.6);
  });

  it("it is wall seconds: at 2x it stands as long", () => {
    const b = room(372, [{ kind: "traded", at: 100 }]);
    const row = rowOf(b.rows, "traded");
    const at = (speed: number) =>
      new Timeline(b.rows, b.log, NUMBERS, speed).captions.find(
        (c) => c.row === row,
      )!;
    expect(at(2).read).toBe(at(1).read);
    expect(at(2).light).toBeCloseTo(2 * at(1).light, 9);
  });
});

describe("one moment at a time (2.8)", () => {
  it("a moment due while another has stood STAND_MIN takes the room at once, and the board never waits", () => {
    const b = room(372, [
      { kind: "traded", at: 150 },
      { kind: "vote", at: 166 },
    ]);
    const tl = new Timeline(b.rows, b.log);
    const first = tl.captions.find((c) => c.row === rowOf(b.rows, "traded"))!;
    const second = tl.captions.find((c) => c.row === rowOf(b.rows, "vote"))!;
    expect(second.at - first.at).toBeGreaterThan(NUMBERS.standMin * tl.speed);
    expect(second.at).toBeCloseTo(tl.uFirst(167), 9);
    expect(first.light).toBeCloseTo(second.at - first.at, 9);
    expect(tl.caption(second.at - 0.01)?.row).toBe(first.row);
    expect(tl.caption(second.at + 0.01)?.row).toBe(second.row);
    expect(tl.litRows(second.at + 0.01)).toEqual([second.row]);
  });

  it("a moment cut short stands STAND_MIN first: the next waits while the board keeps moving", () => {
    const b = room(372, [
      { kind: "traded", at: 150 },
      { kind: "vote", at: 153 },
    ]);
    for (const speed of [1, 2]) {
      const tl = new Timeline(b.rows, b.log, NUMBERS, speed);
      const first = tl.captions.find((c) => c.row === rowOf(b.rows, "traded"))!;
      const second = tl.captions.find((c) => c.row === rowOf(b.rows, "vote"))!;
      expect(second.live).toBe(true);
      // Due three keystrokes on, well inside the first's STAND_MIN: it waits for it.
      expect(tl.uFirst(154) - first.at).toBeLessThan(NUMBERS.standMin * speed);
      expect(tl.wall(first.light)).toBeCloseTo(NUMBERS.standMin, 9);
      expect(second.at).toBeCloseTo(first.at + NUMBERS.standMin * speed, 9);
      expect(tl.caption(second.at - 0.01)?.row).toBe(first.row);
      expect(tl.caption(second.at + 0.01)?.row).toBe(second.row);
      // The board keeps its one step through the wait.
      for (let k = 2; k <= 372; k++)
        expect(tl.uFirst(k) - tl.uFirst(k - 1)).toBeCloseTo(tl.step, 9);
    }
  });

  it("a change of speed during the wait keeps the waiting moment, still behind the one up", () => {
    const b = room(372, [
      { kind: "traded", at: 150 },
      { kind: "vote", at: 153 },
    ]);
    const tl = new Timeline(b.rows, b.log);
    const first = tl.captions.find((c) => c.row === rowOf(b.rows, "traded"))!;
    // Past the vote's own start, while it waits for the run.
    const u = tl.uFirst(155);
    expect(u).toBeLessThan(first.at + NUMBERS.standMin);
    const again = new Timeline(b.rows, b.log, NUMBERS, 2, tl.state(u));
    const up = again.captions.find((c) => c.row === first.row)!;
    const next = again.captions.find((c) => c.row === rowOf(b.rows, "vote"))!;
    expect(next.live).toBe(true);
    expect(again.wall(up.light)).toBeCloseTo(NUMBERS.standMin, 9);
    expect(next.at).toBeCloseTo(up.at + NUMBERS.standMin * 2, 9);
    expect(again.caption(again.resumedAt)?.row).toBe(first.row);
  });

  it("a wait that would carry a moment into the end zone drops it, and the one up stands whole", () => {
    // The vote lands just before the zone opens: on its own it fits, but waiting STAND_MIN for
    // the run before it would carry it in.
    const b = room(372, [
      { kind: "traded", at: 300 },
      { kind: "vote", at: 310 },
    ]);
    const tl = new Timeline(b.rows, b.log);
    const first = tl.captions.find((c) => c.row === rowOf(b.rows, "traded"))!;
    const second = tl.captions.find((c) => c.row === rowOf(b.rows, "vote"))!;
    expect(first.live).toBe(true);
    expect(second.live).toBe(false);
    expect(first.light).toBeCloseTo(first.read * tl.speed, 9);
    expect(shows(tl, second.row)).toBe(false);
  });
});

describe("a moment told while it happens (2.8, called live)", () => {
  it("a stretch opens at its start: a run appears as its first placement lands, and stands RESOLVE past its last, or the screen's time if longer", () => {
    const b = room(372, [
      { kind: "run", at: 160, cells: [150, 153, 156, 160], from: 149 },
    ]);
    const tl = new Timeline(b.rows, b.log);
    const c = tl.captions.find((k) => k.row === rowOf(b.rows, "run"))!;
    expect(c.open).toBe(151);
    expect(c.at).toBeCloseTo(tl.uFirst(151), 9);
    const through = tl.wall(tl.uFirst(161) - tl.uFirst(151)) + NUMBERS.resolve;
    expect(c.read).toBeCloseTo(Math.max(NUMBERS.stand, through), 9);
    const phone = new Timeline(b.rows, b.log, { ...NUMBERS, stand: 1.6 });
    expect(phone.captions.find((k) => k.row === c.row)!.read).toBeCloseTo(
      through,
      9,
    );
    // Its row arrives when its event is over.
    expect(tl.arrivals[c.row]).toBeCloseTo(tl.uFirst(161), 9);
  });

  it("a stretch too long to stand opens partway: it stands at most 3.5 s and goes RESOLVE after its event", () => {
    const b = room(372, [
      { kind: "run", at: 200, cells: [140, 170, 200], from: 139 },
    ]);
    const tl = new Timeline(b.rows, b.log);
    const c = tl.captions.find((k) => k.row === rowOf(b.rows, "run"))!;
    expect(c.read).toBeCloseTo(NUMBERS.standMax, 9);
    expect(c.at + c.light).toBeCloseTo(
      tl.uFirst(201) + NUMBERS.resolve * tl.speed,
      9,
    );
  });

  it("a silence is told while the board is quiet: its beat is QUIET_BEAT, it opens as the quiet begins, and no stamp says it twice", () => {
    const b = room(372, [{ kind: "silence", at: 200 }], {
      gaps: { 200: 600, 300: 120 },
    });
    const tl = new Timeline(b.rows, b.log);
    const c = tl.captions.find((k) => k.row === rowOf(b.rows, "silence"))!;
    const beat = tl.beats.find((x) => x.pos === 201)!;
    expect(beat.u1 - beat.u0).toBeCloseTo(NUMBERS.quietBeat, 9);
    expect(NUMBERS.quietBeat).toBe(1.4);
    expect(c.at).toBeCloseTo(beat.u0, 9);
    // The board stands still under it.
    expect(tl.pos(beat.u0 + 0.7)).toBeCloseTo(200 + 0.5, 6);
    for (let u = beat.u0; u < beat.u1; u += 0.05)
      expect(tl.stamp(u)).toBeNull();
    // A gap nobody picked is stamped as ever.
    const other = tl.beats.find((x) => x.pos === 301)!;
    expect(tl.stamp(other.u0 + 0.01)).not.toBeNull();
  });

  it("a mend is traced: the moment stands until its squares are right again, while that fits", () => {
    const b = room(
      372,
      [{ kind: "written-over", at: 152, cells: [10, 11, 12], from: 149 }],
      {
        edit: (events) => {
          for (const [k, cell] of [
            [150, 10],
            [151, 11],
            [152, 12],
          ] as const)
            events[k] = {
              ...events[k]!,
              cell,
              userId: "b",
              value: null,
              correct: false,
              first: false,
            };
          for (const [k, cell] of [
            [155, 10],
            [160, 11],
            [165, 12],
          ] as const)
            events[k] = { ...events[k]!, cell, first: false };
        },
      },
    );
    const tl = new Timeline(b.rows, b.log);
    const c = tl.captions.find((k) => k.row === rowOf(b.rows, "written-over"))!;
    expect(c.open).toBe(151);
    expect(c.mend).toBe(166);
    const through = tl.wall(tl.uFirst(166) - c.at) + NUMBERS.resolve;
    expect(through).toBeGreaterThan(NUMBERS.stand);
    expect(c.read).toBeCloseTo(Math.min(NUMBERS.standMax, through), 9);
  });
});
