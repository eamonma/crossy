// The party TV stages (ENDGAME-SURFACE.md 2.8): its board stands still FREEZE on a wrong letter,
// a writing over and a check, so the sofa sees the wrong state before it is put right. A phone's
// board never stops. The TV takes the time back from the keystrokes since the last moment's row,
// so it reaches every moment's row when the phones do: the room's cues stay where they are.
// Synthetic logs only.
import { describe, expect, it } from "vitest";
import { NUMBERS, TV_NUMBERS, Timeline, numbersFor } from "./clock";
import { buildPlayLog } from "./playLog";
import { logRows } from "./logRows";
import type { LogRow } from "./logRows";
import type { RenderedPick } from "./sentences";
import type { Keystroke } from "./wire";

const COUNT = 372;

/** `COUNT` keystrokes a second apart, square k at keystroke k, an opening at the first and a
 * finish at the last, and one moment of `kind` landing at keystroke `at`, with a wrong state
 * before it: a wrong letter typed five keystrokes before it is put right, or squares written over
 * (or marked by a check) and put right after. Another moment lands at `before`, the last row the
 * room synced on before it. */
function room(
  kind: string,
  at: number,
  before = at - 40,
  /** The moment at `before`: its words, and whether it is a one-line beat. */
  lead: { words?: number; beat?: boolean } = {},
): { rows: LogRow[]; log: ReturnType<typeof buildPlayLog> } {
  const events: Keystroke[] = [];
  for (let k = 0; k < COUNT; k++)
    events.push({
      cell: k,
      userId: k % 2 === 0 ? "a" : "b",
      value: "A",
      atSeconds: 2 + k,
      correct: true,
      first: true,
    });
  const wrong = 1000;
  let cells = [wrong];
  if (kind === "wrong-letter") {
    events[at - 5] = {
      ...events[at - 5]!,
      cell: wrong,
      value: "X",
      correct: false,
      first: false,
    };
    events[at] = { ...events[at]!, cell: wrong };
  } else {
    // Two squares wrong as the moment lands, put right after it.
    cells = [wrong, wrong + 1];
    events[at - 1] = {
      ...events[at - 1]!,
      cell: wrong,
      value: "Q",
      correct: false,
      first: false,
    };
    events[at] = {
      ...events[at]!,
      cell: wrong + 1,
      value: "Z",
      correct: false,
      first: false,
    };
    events[at + 4] = { ...events[at + 4]!, cell: wrong };
    events[at + 8] = { ...events[at + 8]!, cell: wrong + 1 };
  }
  const log = buildPlayLog({
    durationSeconds: 2 + COUNT - 1,
    events,
    rows: [],
  });
  const make = (
    k: string,
    i: number,
    c = [events[i]!.cell],
    from = i,
  ): RenderedPick => ({
    pick: {
      slot: k,
      kind: k,
      atSeconds: events[i]!.atSeconds,
      playFromSeconds: events[from]!.atSeconds,
      cells: c,
      sentences: [],
    },
    parts: [],
    text: "a moment",
    clues: [],
  });
  const led = make("traded", before);
  const picks = [
    make("first-letter", 0),
    {
      ...led,
      pick: { ...led.pick, ...(lead.beat ? { tier: "beat" as const } : {}) },
      text: Array.from({ length: lead.words ?? 2 }, () => "word").join(" "),
    },
    make(kind, at, cells, at - 6),
    ...(at + 60 < COUNT - 1 ? [make("traded", at + 60)] : []),
    make("last-square", COUNT - 1),
  ];
  return { rows: logRows(log, [], picks, new Map()), log };
}

const rowOf = (rows: LogRow[], kind: string): number =>
  rows.findIndex((r) => r.kind === "pick" && r.pick.pick.kind === kind);

/** The play seconds the board stands still, as [start, end) spans, read off the board. */
function stills(tl: Timeline): [number, number][] {
  const out: [number, number][] = [];
  const dt = 0.01;
  let from: number | null = null;
  for (let u = 0; u <= tl.total; u += dt) {
    const frozen = tl.still(u);
    if (frozen && from === null) from = u;
    if (!frozen && from !== null) {
      out.push([from, u]);
      from = null;
    }
  }
  return out;
}

describe("the TV stands still on a wrong state; a phone never does (2.8)", () => {
  it("the TV's numbers are the desktop's with a 0.6 s freeze; a phone's and a desktop's have none", () => {
    expect(TV_NUMBERS.freeze).toBe(0.6);
    expect({ ...TV_NUMBERS, freeze: 0 }).toEqual(NUMBERS);
    expect(NUMBERS.freeze).toBe(0);
    expect(numbersFor(true).freeze).toBe(0);
  });

  for (const kind of ["wrong-letter", "written-over", "check"])
    it(`a ${kind}: the TV's board stands still 0.6 s on the wrong state, at any speed`, () => {
      const b = room(kind, 200);
      for (const speed of [1, 2]) {
        const tl = new Timeline(b.rows, b.log, TV_NUMBERS, speed);
        const spans = stills(tl);
        expect(spans).toHaveLength(1);
        const [u0, u1] = spans[0]!;
        expect(tl.wall(u1 - u0)).toBeCloseTo(0.6, 1);
        // Still on the wrong state: the position does not move, and it is the wrong one.
        const at = kind === "wrong-letter" ? 200 : 201;
        expect(tl.pos(u0 + 0.02)).toBeCloseTo(at, 9);
        expect(tl.pos(u1 - 0.02)).toBeCloseTo(at, 9);
        // The moment is up while it stands still.
        expect(tl.caption(u0 + 0.1)?.row).toBe(rowOf(b.rows, kind));
      }
    });

  it("the same moments never stop a phone's board or a desktop's", () => {
    for (const kind of ["wrong-letter", "written-over", "check"]) {
      const b = room(kind, 200);
      for (const n of [NUMBERS, numbersFor(true)]) {
        const tl = new Timeline(b.rows, b.log, n);
        expect(stills(tl)).toEqual([]);
        for (let k = 2; k <= COUNT; k++)
          expect(tl.uFirst(k) - tl.uFirst(k - 1)).toBeCloseTo(tl.step, 9);
      }
    }
  });

  it("no other kind stops the TV's board", () => {
    for (const kind of ["run", "traded", "vote", "silence", "brand-new"]) {
      const b = room(kind, 200);
      expect(stills(new Timeline(b.rows, b.log, TV_NUMBERS))).toEqual([]);
    }
  });

  it("the TV reaches every moment's row when a phone does: the stop is taken back from the keystrokes since the row before", () => {
    for (const kind of ["wrong-letter", "written-over", "check"]) {
      const b = room(kind, 200);
      const tv = new Timeline(b.rows, b.log, TV_NUMBERS);
      const phone = new Timeline(b.rows, b.log, numbersFor(true));
      b.rows.forEach((r, i) => {
        if (r.kind !== "pick" || i === rowOf(b.rows, kind)) return;
        expect(tv.arrivals[i]).toBeCloseTo(phone.arrivals[i]!, 9);
      });
      // Its own row the TV reaches no later than a phone.
      const own = rowOf(b.rows, kind);
      expect(tv.arrivals[own]!).toBeLessThanOrEqual(
        phone.arrivals[own]! + 0.75 * TV_NUMBERS.freeze,
      );
      expect(tv.total).toBeCloseTo(phone.total, 9);
    }
  });

  it("a play that starts past the wrong state does not stop for it (rewind)", () => {
    const b = room("written-over", 200);
    const tl = new Timeline(b.rows, b.log, TV_NUMBERS, 1, {
      pos: 230,
      caption: null,
      stamp: null,
    });
    expect(stills(tl).filter(([u]) => u >= tl.resumedAt)).toEqual([]);
  });

  it("nothing stops the board in the end zone", () => {
    const b = room("written-over", COUNT - 10, COUNT - 60);
    expect(stills(new Timeline(b.rows, b.log, TV_NUMBERS))).toEqual([]);
  });

  it("the board never stands still for a moment that is not up: one crowded out of the play takes no stand", () => {
    // A 13-word caption opens ten keystrokes before: the wrong letter cannot be told behind it.
    const b = room("wrong-letter", 200, 190, { words: 13 });
    const tl = new Timeline(b.rows, b.log, TV_NUMBERS);
    const own = tl.captions.find(
      (c) => c.row === rowOf(b.rows, "wrong-letter"),
    )!;
    expect(own.live).toBe(false);
    expect(stills(tl)).toEqual([]);
    for (let k = 2; k <= COUNT; k++)
      expect(tl.uFirst(k) - tl.uFirst(k - 1)).toBeCloseTo(tl.step, 9);
  });

  it("a beat never moves a moment's line past the stand the TV takes for it: the beat gives way", () => {
    // A 3-word beat lands twelve keystrokes before, with 1.6 s to read. Letting the wrong letter
    // open partway behind it would open it after its own stand, 1.4 s in.
    const b = room("wrong-letter", 200, 188, { words: 3, beat: true });
    const tl = new Timeline(b.rows, b.log, TV_NUMBERS);
    const beat = tl.captions.find((c) => c.row === rowOf(b.rows, "traded"))!;
    const own = tl.captions.find(
      (c) => c.row === rowOf(b.rows, "wrong-letter"),
    )!;
    expect(beat.live).toBe(false);
    expect(own.live).toBe(true);
    const spans = stills(tl);
    expect(spans).toHaveLength(1);
    expect(tl.caption(spans[0]![0] + 0.1)?.row).toBe(own.row);
    // A phone has no stand to keep, so there the beat is read and the moment opens after it.
    const phone = new Timeline(b.rows, b.log, numbersFor(true));
    expect(
      phone.captions.find((c) => c.row === rowOf(b.rows, "traded"))!.live,
    ).toBe(true);
  });
});
