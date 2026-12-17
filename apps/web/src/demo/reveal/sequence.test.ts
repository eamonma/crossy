// The reveal prototype's order and timing (`?demo=reveal`). Written before sequence.ts.
//
// The order rule: titles run in replay order, the order their moments happened in the game
// (design/post-game/ENDGAME.md section 5.9), so the last square's title lands last. Never by
// squares or any count: people are never ranked (ENDGAME-SURFACE.md 2.8 rule 19), and every
// title gets the same reveal, step for step.
//
// The timing rule: one title is a delayed reveal. The title and the deed each stand their reading
// time (0.5 s plus words at 2.8 a second, 1.6 to 4.5 s), a held beat (1 s; 0.4 s later and alone),
// then the name for 1.5 s. Solo flips it: the deed, the beat, then the title.
import { describe, expect, it } from "vitest";
import type {
  TitleLine,
  WireCredit,
  WireShared,
  WireTitles,
} from "../titles/titlesWire";
import {
  buildSequence,
  cuesOf,
  nextAt,
  positionAt,
  press,
  readFor,
  replayOrder,
  sceneTime,
  SWELL,
  TIMING,
} from "./sequence";
import type { Sequence } from "./sequence";

const line = (text: string): TitleLine => ({ key: text, args: {} });
/** The test's "copy": a line's key is its words. */
const say = (l: TitleLine): string => l.key;

const credit = (
  userId: string,
  atSeconds: number,
  title: string,
  deed: string,
  cells: readonly number[] = [1, 2],
): WireCredit => ({
  userId,
  kind: "k",
  atSeconds,
  cells,
  name: line(title),
  detail: line(deed),
});
const shared = (
  userIds: readonly string[],
  atSeconds: number,
  title: string,
  deed: string,
): WireShared => ({
  kind: "s",
  userIds,
  atSeconds,
  cells: [3, 4],
  name: line(title),
  detail: line(deed),
});

const MEMBERS = ["ann", "bo", "cy", "dee", "eve"];
const NAMES: Record<string, string> = {
  ann: "Ann",
  bo: "Bo",
  cy: "Cy",
  dee: "Dee",
  eve: "Eve",
};
const nameOf = (id: string): string => NAMES[id] ?? id;

const ROOM: WireTitles = {
  credits: [
    // The biggest moment comes last in the list and first in time; the closer at the finish.
    credit("cy", 1400, "The closer", "Last square, in 23 Down."),
    credit("ann", 120, "Mayor of the south end", "Solved 18 squares there."),
    credit("bo", 800, "The saboteur", "Wrote over seven finished squares."),
  ],
  shared: [
    // The photo finish shares the closer's moment: its first square went in before the last.
    shared(["bo", "cy"], 1400, "The photo finish", "The last two squares."),
    shared(
      ["ann", "bo", "cy"],
      500,
      "The huddle",
      "18 Across, built by three.",
    ),
  ],
  bows: ["eve", "dee"],
  room: {
    kind: "hunt",
    atSeconds: 1400,
    cells: [],
    name: line("The 3-Minute Hunt"),
    detail: line("Full at 31:02, done at 34:19."),
  },
};

const seqOf = (titles: WireTitles, beat: number = TIMING.beat): Sequence =>
  buildSequence({ titles, members: MEMBERS, nameOf, say, beat });

describe("replayOrder: titles in the order their moments happened (ENDGAME.md 5.9; ENDGAME-SURFACE 2.8 rule 19, no ranking)", () => {
  it("runs credits and shared credits together by their moment, never by squares", () => {
    const order = replayOrder(ROOM, MEMBERS).map((t) => t.name.key);
    expect(order).toEqual([
      "Mayor of the south end",
      "The huddle",
      "The saboteur",
      "The photo finish",
      "The closer",
    ]);
  });

  it("puts a shared credit before a person's title at the same moment, so the closer lands last", () => {
    const order = replayOrder(ROOM, MEMBERS);
    expect(order[order.length - 1]?.name.key).toBe("The closer");
  });

  it("breaks other ties by the room's member order", () => {
    const tied: WireTitles = {
      ...ROOM,
      shared: [],
      credits: [credit("dee", 50, "D", "d"), credit("bo", 50, "B", "b")],
    };
    expect(replayOrder(tied, MEMBERS).map((t) => t.name.key)).toEqual([
      "B",
      "D",
    ]);
  });
});

describe("readFor: the reading rule (ENDGAME-SURFACE 2.8 rule 5)", () => {
  it("is 0.5 s plus the words at 2.8 a second, between 1.6 and 4.5 s", () => {
    expect(readFor("Wrote over seven finished squares.")).toBeCloseTo(
      0.5 + 5 / 2.8,
      6,
    );
    expect(readFor("The saboteur")).toBe(1.6);
    expect(readFor(new Array(40).fill("word").join(" "))).toBe(4.5);
  });
});

describe("buildSequence: one title's reveal, the same for everyone (ENDGAME-SURFACE 2.8 rule 19)", () => {
  it("stages title, deed, a held beat and the name, in that order", () => {
    const seq = seqOf(ROOM);
    const first = seq.cards[0]!;
    expect(first.kind).toBe("reveal");
    expect(first.steps.map((s) => s.step)).toEqual([
      "title",
      "deed",
      "beat",
      "name",
    ]);
  });

  it("times each step: the title and the deed by reading, a 1 s beat, the name 1.5 s", () => {
    const seq = seqOf(ROOM);
    const saboteur = seq.cards.find((c) => c.title === "The saboteur")!;
    const len = (i: number): number =>
      saboteur.steps[i]!.end - saboteur.steps[i]!.start;
    expect(len(0)).toBeCloseTo(readFor("The saboteur"), 6);
    expect(len(1)).toBeCloseTo(
      readFor("Wrote over seven finished squares."),
      6,
    );
    expect(len(2)).toBeCloseTo(1, 6);
    expect(len(3)).toBeCloseTo(1.5, 6);
    // About five to six seconds a title.
    const whole = saboteur.end - saboteur.start;
    expect(whole).toBeGreaterThan(5);
    expect(whole).toBeLessThan(7);
  });

  it("gives every title the same steps and the same beat and name, whoever it is and however big", () => {
    const seq = seqOf(ROOM);
    const reveals = seq.cards.filter((c) => c.kind === "reveal");
    expect(reveals).toHaveLength(5);
    for (const r of reveals) {
      expect(r.steps.map((s) => s.step)).toEqual([
        "title",
        "deed",
        "beat",
        "name",
      ]);
      const beat = r.steps[2]!;
      const name = r.steps[3]!;
      expect(beat.end - beat.start).toBeCloseTo(TIMING.beat, 6);
      expect(name.end - name.start).toBeCloseTo(TIMING.name, 6);
    }
  });

  it("names nobody before the name step: the title, deed and beat carry no person", () => {
    const seq = seqOf(ROOM);
    const r = seq.cards.find((c) => c.title === "The saboteur")!;
    expect(r.userIds).toEqual(["bo"]);
    // The words of the first three steps are the title and the deed, never a name.
    expect(r.title).not.toContain("Bo");
    expect(r.deed).not.toContain("Bo");
  });

  it("ends on the room title, then the bows, then one line naming everyone, then rests", () => {
    const seq = seqOf(ROOM);
    expect(seq.cards.map((c) => c.kind)).toEqual([
      "reveal",
      "reveal",
      "reveal",
      "reveal",
      "reveal",
      "room",
      "bows",
      "closing",
    ]);
    const bows = seq.cards[6]!;
    // A bow: name and colour, no title, no suspense.
    expect(bows.userIds).toEqual(["dee", "eve"]);
    expect(bows.title).toBeNull();
    expect(bows.steps).toEqual([]);
    expect(seq.cards[7]!.userIds).toEqual(MEMBERS);
    expect(seq.restAt).toBeGreaterThan(seq.cards[7]!.end);
  });

  it("runs one card at a time, a gap between, the first after the finish's hold", () => {
    const seq = seqOf(ROOM);
    expect(seq.cards[0]!.start).toBeCloseTo(TIMING.first, 6);
    seq.cards.forEach((c, i) => {
      const next = seq.cards[i + 1];
      if (next !== undefined)
        expect(next.start).toBeCloseTo(c.end + TIMING.gap, 6);
    });
  });

  it("leaves out the room title and the bows where there are none", () => {
    const seq = seqOf({ ...ROOM, room: null, bows: [] });
    expect(seq.cards.map((c) => c.kind).slice(-2)).toEqual([
      "reveal",
      "closing",
    ]);
  });

  it("holds a shorter beat when watched later and alone (0.4 s)", () => {
    const seq = seqOf(ROOM, TIMING.laterBeat);
    expect(TIMING.laterBeat).toBeCloseTo(0.4, 6);
    for (const r of seq.cards.filter((c) => c.kind === "reveal")) {
      const beat = r.steps[2]!;
      expect(beat.end - beat.start).toBeCloseTo(0.4, 6);
    }
    expect(seq.restAt).toBeCloseTo(seqOf(ROOM).restAt - 5 * 0.6, 6);
  });
});

describe("the closing line comes from the catalog (endgame.reveal.closing)", () => {
  it("closes a room on its own line, naming everyone", () => {
    const closing = seqOf(ROOM).cards.at(-1)!;
    expect(closing.kind).toBe("closing");
    expect(closing.title).toBe("We solved it.");
    expect(closing.userIds).toEqual(MEMBERS);
  });

  it("closes a solo on the solver's line", () => {
    const solo = buildSequence({
      titles: {
        credits: [
          credit("june", 9, "The closer", "You filled the last square."),
        ],
        shared: [],
        bows: [],
        room: null,
      },
      members: ["june"],
      nameOf: () => "June",
      say,
      beat: TIMING.beat,
    });
    const closing = solo.cards.at(-1)!;
    expect(solo.cards.map((c) => c.kind)).toEqual(["reveal", "closing"]);
    expect(closing.title).toBe("You solved it.");
    expect(solo.restAt).toBeGreaterThan(closing.end);
  });
});

describe("solo flips it: the name is never in doubt, so the title is the reveal", () => {
  const SOLO: WireTitles = {
    credits: [
      credit("june", 1290, "The closer", "You filled the last square."),
    ],
    shared: [],
    bows: [],
    room: null,
  };
  const solo = buildSequence({
    titles: SOLO,
    members: ["june"],
    nameOf: () => "June",
    say,
    beat: TIMING.beat,
  });

  it("stages the deed, the beat, then the title", () => {
    const r = solo.cards[0]!;
    expect(solo.solo).toBe(true);
    expect(r.steps.map((s) => s.step)).toEqual(["deed", "beat", "title"]);
  });

  it("gives the title at least the name's time and its reading", () => {
    const title = solo.cards[0]!.steps[2]!;
    expect(title.end - title.start).toBeCloseTo(
      Math.max(TIMING.name, readFor("The closer")),
      6,
    );
  });
});

describe("positionAt: where the reveal is at a moment", () => {
  const seq = seqOf(ROOM);
  const first = seq.cards[0]!;

  it("is the finish before the first title", () => {
    expect(positionAt(seq, 0).phase).toBe("lead");
    expect(positionAt(seq, first.start - 0.01).phase).toBe("lead");
  });

  it("is a card's step, with its progress", () => {
    const beat = first.steps[2]!;
    const mid = (beat.start + beat.end) / 2;
    const p = positionAt(seq, mid);
    expect(p.phase).toBe("card");
    expect(p.index).toBe(0);
    expect(p.step).toBe("beat");
    expect(p.progress).toBeCloseTo(0.5, 6);
  });

  it("is the gap after a card, then the next card, then rest", () => {
    expect(positionAt(seq, first.end + 0.01)).toMatchObject({
      phase: "gap",
      index: 0,
    });
    expect(positionAt(seq, seq.cards[1]!.start).index).toBe(1);
    expect(positionAt(seq, seq.restAt).phase).toBe("rest");
  });
});

describe("Next: anyone may press it, and every screen advances together", () => {
  const seq = seqOf(ROOM);
  const first = seq.cards[0]!;

  it("moves to the start of the next step", () => {
    const inTitle = first.steps[0]!.start + 0.2;
    expect(nextAt(seq, inTitle)).toBeCloseTo(first.steps[1]!.start, 6);
    const inName = first.steps[3]!.start + 0.1;
    expect(nextAt(seq, inName)).toBeCloseTo(seq.cards[1]!.start, 6);
  });

  it("from the finish, brings the first title; from a gap, the next card; at rest, stays", () => {
    expect(nextAt(seq, 1)).toBeCloseTo(first.start, 6);
    expect(nextAt(seq, first.end + 0.1)).toBeCloseTo(seq.cards[1]!.start, 6);
    expect(nextAt(seq, seq.restAt + 3)).toBeCloseTo(seq.restAt + 3, 6);
  });

  it("from the last card, brings the rest", () => {
    const last = seq.cards[seq.cards.length - 1]!;
    expect(nextAt(seq, last.start + 0.1)).toBeCloseTo(seq.restAt, 6);
  });

  it("shifts the scene's one clock, so every screen reading it moves at once, whoever pressed", () => {
    const clock = { shift: 0 };
    const wall = first.steps[0]!.start + 0.3;
    const pressed = press(clock, seq, wall);
    const t = sceneTime(pressed, wall);
    expect(t).toBeCloseTo(first.steps[1]!.start, 6);
    // Then it runs on its own from there.
    expect(sceneTime(pressed, wall + 1)).toBeCloseTo(t + 1, 6);
  });
});

describe("cuesOf: Gilt's rise in the beat and its landing on the name", () => {
  const seq = seqOf(ROOM);

  it("rises into each name and lands on it", () => {
    const cues = cuesOf(seq);
    const reveals = seq.cards.filter((c) => c.kind === "reveal");
    const lands = cues.filter((c) => c.cue === "land");
    const rises = cues.filter((c) => c.cue === "rise");
    expect(lands.map((c) => c.at)).toEqual(
      reveals.map((r) => r.steps[3]!.start),
    );
    rises.forEach((r, i) => {
      const reveal = reveals[i]!;
      // Gilt's swell grows for 0.95 s and peaks as the name lands; with a 1 s beat it starts in
      // the beat.
      expect(r.at).toBeCloseTo(reveal.steps[3]!.start - SWELL, 6);
      expect(r.at).toBeGreaterThanOrEqual(reveal.steps[2]!.start - 1e-9);
    });
  });
});
