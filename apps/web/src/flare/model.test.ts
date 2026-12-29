// A room's flare as a viewer sees it (design/solve/FLARE.md F7, F10, F12, F14, F15, F16), over an
// explicit clock, on the shared 5 by 4 fixture (fixture.ts).
import { describe, expect, it } from "vitest";
import type { FlareNotice } from "@crossy/protocol";
import { fixturePuzzle } from "./fixture";
import {
  FLARE_BACK_MS,
  FLARE_FADE_MS,
  FLARE_MARKS_MS,
  flareEnd,
  flarePhase,
  goToFlare,
  receiveFlare,
} from "./model";
import type { FlareRoom, FlareShown } from "./model";

const puzzle = fixturePuzzle();
const PEOPLE: Record<
  string,
  { name: string; color: string; avatarUrl: string | null }
> = {
  mara: { name: "Mara", color: "#6F66D4", avatarUrl: "x:mara" },
  jun: { name: "Jun", color: "#DE5722", avatarUrl: null },
};

function room(over: Partial<FlareRoom> = {}): FlareRoom {
  return {
    selfUserId: "me",
    puzzle,
    ongoing: true,
    boardShown: true,
    person: (id) => PEOPLE[id] ?? null,
    ...over,
  };
}

const notice = (
  userId: string,
  cell: number,
  direction: "across" | "down",
): FlareNotice => ({ type: "flare", userId, cell, direction });

function shown(r: ReturnType<typeof receiveFlare>): FlareShown {
  if (r.shown === null) throw new Error("nothing shown");
  return r.shown;
}

describe("F7 pinned", () => {
  it("F7: a flare marks the word of the square and direction it was sent with", () => {
    const s = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    expect(s.clue.cells).toEqual([7, 8, 9]);
    expect(s.clue.direction).toBe("across");
    expect(s.callers).toEqual([
      {
        userId: "mara",
        name: "Mara",
        color: "#6F66D4",
        avatarUrl: "x:mara",
        cell: 8,
      },
    ]);
  });

  it("F7: a direction with no word falls back to the other, as the sender's client does (F4)", () => {
    const s = shown(receiveFlare(null, notice("mara", 5, "across"), room(), 0));
    expect(s.clue.number).toBe(1);
    expect(s.clue.direction).toBe("down");
  });
});

describe("F10 how long", () => {
  it("F10: the marks hold 5 seconds from arrival, then fade over 300 ms, then are gone", () => {
    const s = shown(
      receiveFlare(null, notice("mara", 8, "across"), room(), 1000),
    );
    expect(FLARE_MARKS_MS).toBe(5000);
    expect(FLARE_FADE_MS).toBe(300);
    expect(flarePhase(s, 1000)).toBe("on");
    expect(flarePhase(s, 5999)).toBe("on");
    expect(flarePhase(s, 6000)).toBe("fading");
    expect(flarePhase(s, 6299)).toBe("fading");
    expect(flarePhase(s, 6300)).toBe("gone");
  });
});

describe("F19 the TV's longer hold", () => {
  it("F19: a screen may hold a call longer, about 8 seconds, and a join restarts that", () => {
    const a = shown(
      receiveFlare(null, notice("mara", 8, "across"), room(), 0, 8000),
    );
    expect(flareEnd(a)).toBe(8000);
    const j = shown(
      receiveFlare(a, notice("jun", 9, "across"), room(), 6000, 8000),
    );
    expect(flareEnd(j)).toBe(14000);
  });
});

describe("F14 one at a time", () => {
  it("F14: a newer flare for a different word replaces the one showing", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const r = receiveFlare(a, notice("jun", 15, "across"), room(), 2000);
    expect(r.change).toBe("replaced");
    expect(shown(r).clue.number).toBe(7);
    expect(shown(r).callers.map((c) => c.userId)).toEqual(["jun"]);
    expect(shown(r).key).not.toBe(a.key);
    expect(flareEnd(shown(r))).toBe(2000 + FLARE_MARKS_MS);
  });

  it("F14: a newer flare in the word showing joins it, and the 5 seconds start over", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const r = receiveFlare(a, notice("jun", 9, "across"), room(), 3000);
    expect(r.change).toBe("joined");
    expect(shown(r).key).toBe(a.key);
    expect(shown(r).callers.map((c) => [c.userId, c.cell])).toEqual([
      ["mara", 8],
      ["jun", 9],
    ]);
    expect(flareEnd(shown(r))).toBe(3000 + FLARE_MARKS_MS);
  });

  it("F14: a square of the word sent the other way names another word, so it replaces", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const r = receiveFlare(a, notice("jun", 8, "down"), room(), 1000);
    expect(r.change).toBe("replaced");
    expect(shown(r).clue.direction).toBe("down");
  });

  it("F14: a second flare from someone already in the line moves their square and restarts the time", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const b = shown(receiveFlare(a, notice("jun", 9, "across"), room(), 1000));
    const r = receiveFlare(b, notice("mara", 7, "across"), room(), 4000);
    expect(r.change).toBe("moved");
    expect(shown(r).callers.map((c) => [c.userId, c.cell])).toEqual([
      ["jun", 9],
      ["mara", 7],
    ]);
    expect(flareEnd(shown(r))).toBe(4000 + FLARE_MARKS_MS);
  });

  it("F14: a flare after the last one has gone starts afresh", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const r = receiveFlare(a, notice("jun", 9, "across"), room(), 7000);
    expect(r.change).toBe("new");
    expect(shown(r).callers.map((c) => c.userId)).toEqual(["jun"]);
  });
});

describe("F15 whose flare", () => {
  it("F15: the viewer's own flare, from their other device, shows nothing", () => {
    const r = receiveFlare(null, notice("me", 8, "across"), room(), 0);
    expect(r).toEqual({ shown: null, change: "ignored" });
  });

  it("F15: a flare whose square is not playable shows nothing and leaves the one showing", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    for (const cell of [6, 13, 20, -1, 1.5]) {
      const r = receiveFlare(a, notice("jun", cell, "across"), room(), 100);
      expect(r.change).toBe("ignored");
      expect(r.shown).toBe(a);
    }
  });

  it("F15: a sender with no known name shows with no name, for the line to call unnamed", () => {
    const s = shown(
      receiveFlare(null, notice("stranger", 8, "across"), room(), 0),
    );
    expect(s.callers[0]).toMatchObject({
      userId: "stranger",
      name: null,
      avatarUrl: null,
    });
  });

  it("F10: nothing shows outside an ongoing game", () => {
    const r = receiveFlare(
      null,
      notice("mara", 8, "across"),
      room({ ongoing: false }),
      0,
    );
    expect(r.change).toBe("ignored");
  });
});

describe("F16 nothing queues", () => {
  it("F16: a flare that lands while the board is off screen shows nothing and is not kept", () => {
    const r = receiveFlare(
      null,
      notice("mara", 8, "across"),
      room({ boardShown: false }),
      0,
    );
    expect(r).toEqual({ shown: null, change: "ignored" });
  });
});

describe("F12 go, and back", () => {
  it("F12: going keeps the line for about 4 seconds more, with the way back", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const from = { cell: 15, direction: "down" as const };
    const g = goToFlare(a, from, 4500);
    expect(FLARE_BACK_MS).toBe(4000);
    expect(g.went).toEqual({ from, until: 4500 + FLARE_BACK_MS });
    expect(flareEnd(g)).toBe(8500);
    expect(flarePhase(g, 6000)).toBe("on");
  });

  it("F12: going early never cuts the marks short", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const g = goToFlare(a, { cell: 0, direction: "across" }, 200);
    expect(flareEnd(g)).toBe(FLARE_MARKS_MS);
  });

  it("F12: a join after going keeps the way back", () => {
    const a = shown(receiveFlare(null, notice("mara", 8, "across"), room(), 0));
    const g = goToFlare(a, { cell: 0, direction: "across" }, 1000);
    const j = shown(receiveFlare(g, notice("jun", 9, "across"), room(), 2000));
    expect(j.went).toEqual(g.went);
  });
});
