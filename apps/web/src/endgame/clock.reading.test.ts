// Reading a moment's line (ENDGAME-SURFACE.md 2.8, "Reading a line"): a line stands the time its
// words take, whatever its tier; it is never cut short of that; a line due while another is read
// waits a little or is not told; a silence rests the board for as long as its line takes to read;
// and ten to go is told inside the end zone. Synthetic logs only.
import { describe, expect, it } from "vitest";
import { NUMBERS, Timeline, numbersFor, readTime, wordsOf } from "./clock";
import { QUIET_COUNT, liveOf, toldAt } from "./live";
import { buildPlayLog } from "./playLog";
import { logRows } from "./logRows";
import type { LogRow } from "./logRows";
import type { RenderedPick } from "./sentences";
import type { Keystroke, WirePick } from "./wire";

interface PickSpec {
  kind: string;
  tier?: "beat";
  /** The keystroke the moment lands on. */
  at: number;
  /** A run told live over the squares of keystrokes `at - run + 1` to `at`. */
  run?: number;
  /** The words of its first sentence, and of what follows it. */
  words?: number;
  deck?: number;
  sentences?: WirePick["sentences"];
}

const line = (words: number): string =>
  Array.from({ length: words }, () => "word").join(" ");

/** 372 keystrokes a solve second apart (a step of 0.125 s at 1x), each to its own square, with
 * `gaps` seconds more before the keystrokes given; an opening, a finish, and `picks` between. */
function room(
  picks: PickSpec[],
  gaps: Record<number, number> = {},
  count = 372,
): { rows: LogRow[]; log: ReturnType<typeof buildPlayLog> } {
  const events: Keystroke[] = [];
  let t = 2;
  for (let k = 0; k < count; k++) {
    if (k > 0) t += 1 + (gaps[k] ?? 0);
    events.push({
      cell: k,
      userId: "a",
      value: "A",
      atSeconds: t,
      correct: true,
      first: true,
    });
  }
  const log = buildPlayLog({ durationSeconds: t, events, rows: [] });
  const make = (s: PickSpec): RenderedPick => {
    const at = events[s.at]!.atSeconds;
    const first = s.run ? s.at - s.run + 1 : s.at;
    const lead = line(s.words ?? 4);
    return {
      pick: {
        slot: s.kind,
        kind: s.kind,
        atSeconds: at,
        playFromSeconds: events[first]!.atSeconds - (s.run ? 0.5 : 0),
        cells: s.run
          ? Array.from({ length: s.run }, (_, i) => first + i)
          : [s.at],
        sentences: s.sentences ?? [],
        ...(s.tier === undefined ? {} : { tier: s.tier }),
      },
      parts: [],
      text: s.deck ? `${lead} ${line(s.deck)}` : lead,
      lead,
      clues: [],
    };
  };
  const all = [
    make({ kind: "first-letter", tier: "beat", at: 0, words: 3 }),
    ...picks.map(make),
    make({ kind: "last-square", at: count - 1, words: 6 }),
  ];
  return { rows: logRows(log, [], all, new Map()), log };
}

const PHONE = numbersFor(true);

const at = (b: ReturnType<typeof room>, tl: Timeline, k: number) => {
  const t = b.log.events[k]!.atSeconds;
  const row = b.rows.findIndex(
    (r) =>
      r.kind === "pick" &&
      r.pick.pick.atSeconds === t &&
      r.pick.pick.kind !== "first-letter" &&
      r.pick.pick.kind !== "last-square",
  );
  return tl.captions.find((c) => c.row === row)!;
};

describe("a line stands its reading time (2.8)", () => {
  it("READ_LEAD to find it and its words at READ_RATE, between STAND_MIN and STAND_MAX", () => {
    expect(NUMBERS.readLead).toBe(0.5);
    expect(NUMBERS.readRate).toBe(2.8);
    expect(NUMBERS.standMin).toBe(1.6);
    expect(NUMBERS.standMax).toBe(4.5);
    expect(wordsOf("Quiet for 2:43.")).toBe(3);
    expect(wordsOf("  Jules placed  the first square in 5 Across. ")).toBe(8);
    expect(readTime(3)).toBe(1.6);
    expect(readTime(4)).toBeCloseTo(0.5 + 4 / 2.8, 9);
    expect(readTime(8)).toBeCloseTo(0.5 + 8 / 2.8, 9);
    expect(readTime(13)).toBe(4.5);
  });

  it("a beat stands its words' time, like any line: never a fixed glance", () => {
    const b = room([
      { kind: "long-one", tier: "beat", at: 100, words: 8 },
      { kind: "traded", at: 200, words: 8 },
      { kind: "halfway", tier: "beat", at: 260, words: 3 },
    ]);
    const tl = new Timeline(b.rows, b.log, PHONE);
    expect(at(b, tl, 100).read).toBeCloseTo(0.5 + 8 / 2.8, 9);
    expect(at(b, tl, 200).read).toBeCloseTo(0.5 + 8 / 2.8, 9);
    expect(at(b, tl, 260).read).toBeCloseTo(1.6, 9);
  });

  it("the words are what the screen says: a phone's one line, a desktop's whole caption", () => {
    const b = room([{ kind: "traded", at: 150, words: 3, deck: 5 }]);
    expect(PHONE.says).toBe("line");
    expect(NUMBERS.says).toBe("caption");
    expect(at(b, new Timeline(b.rows, b.log, PHONE), 150).read).toBeCloseTo(
      1.6,
      9,
    );
    expect(at(b, new Timeline(b.rows, b.log, NUMBERS), 150).read).toBeCloseTo(
      0.5 + 8 / 2.8,
      9,
    );
  });

  it("it is wall seconds: at 2x it stands as long", () => {
    const b = room([{ kind: "traded", at: 100, words: 6 }]);
    const one = at(b, new Timeline(b.rows, b.log, PHONE, 1), 100);
    const two = at(b, new Timeline(b.rows, b.log, PHONE, 2), 100);
    expect(two.read).toBeCloseTo(one.read, 9);
    expect(two.light).toBeCloseTo(2 * one.light, 9);
  });
});

describe("crowding: never cut short, a short wait, or not told (2.8)", () => {
  it("no line is cut short of its reading time and no two are up at once, at any speed", () => {
    const ks = [100, 108, 118, 124, 150, 152, 154, 200, 216, 232, 248];
    const b = room(
      ks.map((k, i) => ({
        kind: i % 3 === 0 ? "traded" : "halfway",
        ...(i % 3 === 0 ? {} : { tier: "beat" as const }),
        at: k,
        words: 3 + ((i * 2) % 7),
      })),
    );
    for (const speed of [0.5, 1, 1.5, 2, 4]) {
      const tl = new Timeline(b.rows, b.log, PHONE, speed);
      const told = tl.captions
        .filter((c) => c.live)
        .sort((x, y) => x.at - y.at);
      expect(told.length).toBeGreaterThan(1);
      told.forEach((c, i) => {
        const row = b.rows[c.row]!;
        if (row.kind !== "pick" || c.row === tl.finish) return;
        const need = readTime(wordsOf(row.pick.lead ?? row.pick.text));
        expect(tl.wall(c.light)).toBeGreaterThanOrEqual(need - 1e-6);
        const next = told[i + 1];
        if (next) expect(c.at + c.light).toBeLessThanOrEqual(next.at + 1e-6);
      });
    }
  });

  it("a line due while another is read waits for it, at most WAIT_MOST, and the board keeps pace", () => {
    expect(NUMBERS.waitMost).toBe(1);
    // 8 words stand 3.36 s. The next is due 2.75 s in: it waits 0.6 s.
    const b = room([
      { kind: "traded", at: 150, words: 8 },
      { kind: "vote", at: 172, words: 4 },
    ]);
    const tl = new Timeline(b.rows, b.log, PHONE);
    const first = at(b, tl, 150);
    const second = at(b, tl, 172);
    expect(first.at).toBeCloseTo(tl.uFirst(151), 9);
    expect(tl.wall(first.light)).toBeCloseTo(0.5 + 8 / 2.8, 9);
    expect(second.live).toBe(true);
    expect(second.at).toBeCloseTo(first.at + first.light, 9);
    expect(tl.caption(second.at - 0.01)?.row).toBe(first.row);
    expect(tl.caption(second.at + 0.01)?.row).toBe(second.row);
    for (let k = 2; k <= 372; k++)
      expect(tl.uFirst(k) - tl.uFirst(k - 1)).toBeCloseTo(tl.step, 9);
  });

  it("past WAIT_MOST the later of two of a tier is not told, and keeps its row", () => {
    // Due 1.25 s in: it would wait 2.1 s.
    const b = room([
      { kind: "traded", at: 150, words: 8 },
      { kind: "vote", at: 160, words: 4 },
    ]);
    const tl = new Timeline(b.rows, b.log, PHONE);
    expect(at(b, tl, 150).live).toBe(true);
    expect(at(b, tl, 160).live).toBe(false);
    expect(tl.arrivals[at(b, tl, 160).row]).toBeCloseTo(tl.uFirst(161), 9);
  });

  it("a beat gives way to a full moment wholly: never flashed and cut", () => {
    const b = room([
      { kind: "long-one", tier: "beat", at: 150, words: 8 },
      { kind: "traded", at: 160, words: 4 },
    ]);
    const tl = new Timeline(b.rows, b.log, PHONE);
    expect(at(b, tl, 150).live).toBe(false);
    expect(at(b, tl, 160).at).toBeCloseTo(tl.uFirst(161), 9);
    // With room to be read first, both are told.
    const apart = room([
      { kind: "long-one", tier: "beat", at: 150, words: 8 },
      { kind: "traded", at: 180, words: 4 },
    ]);
    const ta = new Timeline(apart.rows, apart.log, PHONE);
    expect(at(apart, ta, 150).live).toBe(true);
    expect(at(apart, ta, 180).at).toBeCloseTo(ta.uFirst(181), 9);
  });

  it("a moment told live opens partway, to let the line before it be read", () => {
    // A run over keystrokes 160 to 175, told live; a 3-word beat lands ten keystrokes before.
    const b = room([
      { kind: "halfway", tier: "beat", at: 150, words: 3 },
      { kind: "run", at: 175, run: 16, words: 6 },
    ]);
    const tl = new Timeline(b.rows, b.log, PHONE);
    const beat = at(b, tl, 150);
    const run = at(b, tl, 175);
    expect(tl.wall(beat.light)).toBeCloseTo(1.6, 9);
    expect(run.live).toBe(true);
    expect(run.at).toBeCloseTo(beat.at + beat.light, 9);
    expect(run.open).toBeGreaterThan(161);
    expect(run.at + run.light).toBeGreaterThanOrEqual(
      tl.uFirst(176) + NUMBERS.resolve - 1e-9,
    );
  });

  it("reading does not speed up, so faster play tells fewer lines, each whole", () => {
    const b = room([
      { kind: "long-one", tier: "beat", at: 100, words: 8 },
      { kind: "halfway", tier: "beat", at: 130, words: 6 },
    ]);
    const slow = new Timeline(b.rows, b.log, PHONE, 1);
    expect(at(b, slow, 100).live).toBe(true);
    expect(at(b, slow, 130).live).toBe(true);
    const fast = new Timeline(b.rows, b.log, PHONE, 4);
    expect(fast.wall(at(b, fast, 100).light)).toBeCloseTo(0.5 + 8 / 2.8, 9);
    expect(at(b, fast, 130).live).toBe(false);
  });
});

describe("quiet (2.8)", () => {
  const gaps = { 150: 162 };

  it("the board rests QUIET_BEAT and its line stands through the rest and RESOLVE", () => {
    expect(NUMBERS.quietBeat).toBe(1.8);
    const b = room([{ kind: "silence", at: 150, words: 3 }], gaps);
    for (const speed of [0.5, 1, 2, 4]) {
      const tl = new Timeline(b.rows, b.log, PHONE, speed);
      const c = at(b, tl, 150);
      expect(c.live).toBe(true);
      expect(c.at).toBeCloseTo(tl.uFirst(150), 9);
      expect(tl.uFirst(151) - tl.uFirst(150)).toBeCloseTo(1.8, 9);
      expect(tl.wall(c.light)).toBeCloseTo(
        Math.max(1.6, 1.8 / speed + NUMBERS.resolve),
        9,
      );
      expect(tl.stamp(tl.uFirst(150) + 0.3 * speed)).toBeNull();
    }
  });

  it("its span lands in the first QUIET_COUNT of the rest, easing out, then stands still", () => {
    expect(QUIET_COUNT).toBe(0.6);
    const b = room(
      [
        {
          kind: "silence",
          at: 150,
          sentences: [{ key: "quiet.gap", args: { span: { duration: 163 } } }],
        },
      ],
      gaps,
    );
    const row = b.rows.find(
      (r) => r.kind === "pick" && r.pick.pick.kind === "silence",
    )!;
    if (row.kind !== "pick") throw new Error("no silence");
    const pick = row.pick.pick;
    const live = liveOf(pick, b.log);
    const span = (pos: number): number =>
      (
        toldAt(pick, live, 151, pos, b.log).sentences[0]!.args["span"] as {
          duration: number;
        }
      ).duration;
    expect(span(150.15)).toBeGreaterThan(163 / 2);
    expect(span(150.15)).toBeLessThan(163);
    expect(span(150.3)).toBeGreaterThan(span(150.15));
    expect(span(150.61)).toBe(163);
    expect(span(150.9)).toBe(163);
    expect(toldAt(pick, live, 151, 151, b.log)).toBe(pick);
  });

  it("the clock the pill reads runs with the line", () => {
    const b = room([{ kind: "silence", at: 150, words: 3 }], gaps);
    const tl = new Timeline(b.rows, b.log, PHONE);
    const from = b.log.events[149]!.atSeconds;
    expect(tl.clock(b.log, 150)).toBeCloseTo(from, 9);
    expect(tl.clock(b.log, 150.61)).toBeCloseTo(from + 163, 6);
    expect(tl.clock(b.log, 150.9)).toBeCloseTo(from + 163, 6);
    expect(tl.clock(b.log, 150.15)).toBeGreaterThan(from + 163 / 2);
    expect(tl.clock(b.log, 100.5)).toBeCloseTo(b.log.toSeconds(100.5), 9);
  });

  it("a silence that is not told takes the plain beat and its stamp", () => {
    // A 13-word line opens just before the quiet: the silence cannot be told behind it.
    const b = room(
      [
        { kind: "traded", at: 146, words: 13 },
        { kind: "silence", at: 150, words: 3 },
      ],
      gaps,
    );
    const tl = new Timeline(b.rows, b.log, PHONE);
    expect(at(b, tl, 150).live).toBe(false);
    expect(tl.uFirst(151) - tl.uFirst(150)).toBeCloseTo(NUMBERS.beat, 9);
    expect(tl.stamp(tl.uFirst(150) + 0.1)?.seconds).toBe(163);
  });

  it("a silence told as a beat opens as the quiet begins, on the plain beat, with no stamp", () => {
    const b = room(
      [{ kind: "silence", tier: "beat", at: 150, words: 3 }],
      gaps,
    );
    const tl = new Timeline(b.rows, b.log, PHONE);
    const c = at(b, tl, 150);
    expect(c.live).toBe(true);
    expect(c.at).toBeCloseTo(tl.uFirst(150), 9);
    expect(tl.uFirst(151) - tl.uFirst(150)).toBeCloseTo(NUMBERS.beat, 9);
    expect(tl.wall(c.light)).toBeCloseTo(1.6, 9);
    expect(tl.stamp(tl.uFirst(150) + 0.1)).toBeNull();
  });
});

describe("ten to go (2.8)", () => {
  it("is told inside the end zone when it can be read before the last letter lands", () => {
    // Ten squares left with twenty keystrokes to play: 2.5 s to the last letter at 1x.
    const b = room([
      { kind: "ten-to-go", tier: "beat", at: 351, words: 3 },
      { kind: "halfway", tier: "beat", at: 345, words: 3 },
    ]);
    const tl = new Timeline(b.rows, b.log, PHONE);
    const c = at(b, tl, 351);
    expect(c.live).toBe(true);
    expect(c.at).toBeGreaterThan(tl.zone);
    expect(c.at).toBeCloseTo(tl.uFirst(352), 9);
    expect(c.at + c.light).toBeLessThanOrEqual(tl.uFirst(372) + 1e-9);
    expect(at(b, tl, 345).live).toBe(false);
    // At 2x the last twenty play in 1.25 s: it cannot be read, so it is not told.
    expect(at(b, new Timeline(b.rows, b.log, PHONE, 2), 351).live).toBe(false);
  });
});
