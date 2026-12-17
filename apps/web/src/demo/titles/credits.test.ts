// The titles prototype's ordering and timing (`?demo=titles`). Written before credits.ts.
//
// The order rule: credits come in order of appearance, the solve-clock moment each title is
// about, never by squares or any other count (ENDGAME-SURFACE.md 2.8 rule 19: rooms may be
// compared, people never). The timing rule: every line on the TV stands its reading time,
// READ_LEAD plus its words at READ_RATE, held between STAND_MIN and STAND_MAX (2.8 rule 5), and
// nothing is cut short (rule 6).
import { describe, expect, it } from "vitest";
import { TV_NUMBERS } from "../../endgame/clock";
import {
  appearance,
  finaleCards,
  pages,
  rollSpeed,
  standFor,
  timeline,
  wordsOn,
} from "./credits";
import type { TitleLine, WireCredit, WireTitles } from "./titlesWire";

const line = (key: string): TitleLine => ({ key, args: {} });
const credit = (
  userId: string,
  atSeconds: number,
  squares: number,
): WireCredit => ({
  userId,
  kind: "took-region",
  atSeconds,
  cells: Array.from({ length: squares }, (_, i) => i),
  name: line(`name.${userId}`),
  detail: line(`detail.${userId}`),
});

const MEMBERS = ["ann", "bo", "cy", "dee", "eve"];

const ROOM: WireTitles = {
  // The biggest contributor (40 squares) acted last; the smallest (2) first.
  credits: [credit("cy", 900, 40), credit("ann", 12, 2), credit("bo", 400, 17)],
  shared: [
    {
      kind: "last-two",
      userIds: ["cy", "bo"],
      atSeconds: 1300,
      cells: [3, 4],
      name: line("name.lastTwo"),
      detail: line("detail.lastTwo"),
    },
    {
      kind: "hands",
      userIds: ["ann", "bo", "cy"],
      atSeconds: 600,
      cells: [5, 6, 7, 8, 9],
      name: line("name.hands"),
      detail: line("detail.hands"),
    },
  ],
  bows: ["eve", "dee"],
  room: {
    kind: "hunt",
    atSeconds: 1300,
    cells: [],
    name: line("room.hunt"),
    detail: line("room.huntDetail"),
  },
};

describe("appearance: credits in order of appearance (ENDGAME-SURFACE 2.8 rule 19)", () => {
  it("orders credits by their moment on the solve clock, never by squares", () => {
    const order = appearance(ROOM, MEMBERS).credits.map((c) => c.userIds[0]);
    expect(order).toEqual(["ann", "bo", "cy"]);
  });

  it("breaks a tie in time by the room's member order, never by a count", () => {
    const tied: WireTitles = {
      ...ROOM,
      credits: [
        credit("cy", 50, 1),
        credit("ann", 50, 90),
        credit("bo", 50, 30),
      ],
    };
    const order = appearance(tied, MEMBERS).credits.map((c) => c.userIds[0]);
    expect(order).toEqual(["ann", "bo", "cy"]);
  });

  it("orders shared credits by their moment, and bows by the room's member order", () => {
    const a = appearance(ROOM, MEMBERS);
    expect(a.shared.map((s) => s.name?.key)).toEqual([
      "name.hands",
      "name.lastTwo",
    ]);
    expect(a.bows.map((b) => b.userIds[0])).toEqual(["dee", "eve"]);
  });

  it("gives a bow no words: a name and a colour only", () => {
    const [bow] = appearance(ROOM, MEMBERS).bows;
    expect(bow).toMatchObject({ kind: "bow", name: null, detail: null });
  });
});

describe("finaleCards: what each direction stages, in order", () => {
  it("Curtain call rolls the credits, the shared credits and the bows, and closes on the room title", () => {
    const cards = finaleCards("curtain", ROOM, MEMBERS);
    expect(cards.map((c) => c.kind)).toEqual([
      "credit",
      "credit",
      "credit",
      "shared",
      "shared",
      "bows",
      "room",
    ]);
    expect(cards[5]?.userIds).toEqual(["dee", "eve"]);
  });

  it("Place cards captions the board with the room title first, then lands each card", () => {
    const cards = finaleCards("cards", ROOM, MEMBERS);
    expect(cards.map((c) => c.kind)).toEqual([
      "room",
      "credit",
      "credit",
      "credit",
      "shared",
      "shared",
      "bows",
    ]);
  });

  it("Take a bow gives everyone their own bow, then everyone together under the room title", () => {
    const cards = finaleCards("bow", ROOM, MEMBERS);
    expect(cards.map((c) => c.kind)).toEqual([
      "credit",
      "credit",
      "credit",
      "shared",
      "shared",
      "bow",
      "bow",
      "together",
    ]);
    const together = cards[cards.length - 1];
    expect(together?.userIds).toEqual(MEMBERS);
    expect(together?.name?.key).toBe("room.hunt");
  });

  it("leaves the room title out where none was earned, and keeps everyone together", () => {
    const none: WireTitles = { ...ROOM, room: null, bows: [] };
    expect(finaleCards("curtain", none, MEMBERS).map((c) => c.kind)).toEqual([
      "credit",
      "credit",
      "credit",
      "shared",
      "shared",
    ]);
    const bow = finaleCards("bow", none, MEMBERS);
    expect(bow[bow.length - 1]).toMatchObject({
      kind: "together",
      name: null,
    });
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
