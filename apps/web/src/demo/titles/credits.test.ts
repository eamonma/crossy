// The titles prototype's ordering and timing (`?demo=titles`). Written before credits.ts.
//
// The order rule: the titles play in the order the server sends them, the rarest last
// (ENDGAME.md section 5.9), never re-sorted by who placed first, squares or any other count
// (ENDGAME-SURFACE.md 2.8 rule 19: rooms may be compared, people never). The timing rule: every
// line on the TV stands its reading time, READ_LEAD plus its words at READ_RATE, held between
// STAND_MIN and STAND_MAX (2.8 rule 5), and nothing is cut short (rule 6).
import { describe, expect, it } from "vitest";
import { TV_NUMBERS } from "../../endgame/clock";
import {
  appearance,
  finaleCards,
  HOLD_BEFORE,
  pages,
  rollSpeed,
  standFor,
  timeline,
  wordsOn,
} from "./credits";
import type { TitleLine, WireTitle, WireTitles } from "./titlesWire";

const line = (key: string): TitleLine => ({ key, args: {} });
const title = (
  kind: string,
  userIds: readonly string[],
  atSeconds: number,
): WireTitle => ({
  kind,
  userIds,
  atSeconds,
  cells: [atSeconds % 100],
  name: line(`${kind}.name`),
  line: line(`${kind}.line`),
});

const MEMBERS = ["ann", "bo", "cy", "dee", "eve"];

const ROOM: WireTitles = {
  // In playing order: the commonest first, the rarest last, whatever their moments.
  reveal: [
    title("sprinter", ["cy"], 900),
    title("jinx", ["ann", "bo"], 12),
    title("blitz", [], 1300),
    title("proofreader", ["bo"], 400),
  ],
};

describe("appearance: the titles in the server's order (ENDGAME.md 5.9)", () => {
  it("keeps the order sent, never re-sorting by person, squares or moment", () => {
    expect(appearance(ROOM).map((c) => c.name?.key)).toEqual([
      "sprinter.name",
      "jinx.name",
      "blitz.name",
      "proofreader.name",
    ]);
  });

  it("stages one person as a credit, two or more as a shared card, and the room's moment naming nobody", () => {
    const a = appearance(ROOM);
    expect(a.map((c) => c.kind)).toEqual([
      "credit",
      "shared",
      "shared",
      "credit",
    ]);
    expect(a[2]).toMatchObject({ userIds: [], detail: line("blitz.line") });
  });
});

describe("finaleCards: what each direction stages, in order", () => {
  it("Curtain call and Place cards play every title, then name everyone who stayed", () => {
    for (const direction of ["curtain", "cards"] as const) {
      const cards = finaleCards(direction, ROOM, MEMBERS);
      expect(cards.map((c) => c.kind)).toEqual([
        "credit",
        "shared",
        "shared",
        "credit",
        "company",
      ]);
      expect(cards[4]).toMatchObject({ userIds: MEMBERS, name: null });
    }
  });

  it("Take a bow ends with everyone together, under no title", () => {
    const cards = finaleCards("bow", ROOM, MEMBERS);
    expect(cards[cards.length - 1]).toMatchObject({
      kind: "together",
      userIds: MEMBERS,
      name: null,
    });
  });

  it("a room that earned no title still closes on everyone", () => {
    expect(
      finaleCards("curtain", { reveal: [] }, MEMBERS).map((c) => c.kind),
    ).toEqual(["company"]);
  });
});

describe("standFor: a card stands its reading time (2.8 rule 5)", () => {
  it("counts every word the card says: the names, the title and the fact", () => {
    expect(
      wordsOn({
        names: ["Bea"],
        name: "Mayor of the southeast",
        detail: "Solved 17 squares there.",
      }),
    ).toBe(9);
    expect(
      wordsOn({ names: ["Zoe", "Dot", "Bea"], name: null, detail: null }),
    ).toBe(3);
  });

  it("is READ_LEAD plus the words at READ_RATE, between STAND_MIN and STAND_MAX", () => {
    // 9 words: 0.5 + 9 / 2.8
    expect(standFor(9)).toBeCloseTo(0.5 + 9 / 2.8, 6);
    expect(standFor(1)).toBe(TV_NUMBERS.standMin);
    expect(standFor(40)).toBe(TV_NUMBERS.standMax);
  });
});

describe("timeline: one card at a time, each read whole (2.8 rule 6)", () => {
  it("holds the dimmed board before the first title lands", () => {
    expect(timeline([2, 2], 0.4, HOLD_BEFORE)[0]?.start).toBe(HOLD_BEFORE);
    expect(HOLD_BEFORE).toBeGreaterThanOrEqual(1);
    expect(HOLD_BEFORE).toBeLessThanOrEqual(2);
  });

  it("gives each card its whole stand and starts the next only after a gap", () => {
    const stands = [3.7, 4.5, 1.6];
    const t = timeline(stands, 0.4);
    expect(t).toEqual([
      { start: 0, end: 3.7 },
      { start: 4.1, end: 8.6 },
      { start: 9, end: 10.6 },
    ]);
    t.forEach((s, i) => {
      expect(s.end - s.start + 1e-9).toBeGreaterThanOrEqual(
        stands[i] as number,
      );
      const next = t[i + 1];
      if (next !== undefined) expect(next.start).toBeGreaterThan(s.end);
    });
  });
});

describe("rollSpeed: a rolling credit is in full view for at least its reading time", () => {
  it("is set by the line that needs the most time in view", () => {
    const window = 44;
    const items = [
      { height: 9, read: 3.7 },
      { height: 13, read: 4.5 },
      { height: 6, read: 1.6 },
    ];
    const v = rollSpeed(window, items);
    for (const it of items)
      expect((window - it.height) / v).toBeGreaterThanOrEqual(it.read - 1e-9);
    // And no slower than it must be: the tightest line gets exactly its time.
    expect(
      Math.min(...items.map((i) => (window - i.height) / v - i.read)),
    ).toBeCloseTo(0, 9);
  });
});

describe("pages: Reduce Motion's still roll, a page at a time", () => {
  it("cuts the cards into pages and holds each for every card's reading on it", () => {
    const p = pages([3, 4, 2, 2.5, 1.6], 2);
    expect(p).toEqual([
      { first: 0, count: 2, hold: 7 },
      { first: 2, count: 2, hold: 4.5 },
      { first: 4, count: 1, hold: 1.6 },
    ]);
  });
});
