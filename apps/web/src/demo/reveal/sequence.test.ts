// The reveal prototype's order and timing (`?demo=reveal`). Written before sequence.ts.
//
// The order rule: titles run in the order the server sends them, the rarest last
// (design/post-game/ENDGAME.md section 5.9). Never re-sorted by person, squares or any count:
// people are never ranked (ENDGAME-SURFACE.md 2.8 rule 19), and every title gets the same
// reveal, step for step. A moment that is the whole room's lands on everyone.
//
// The timing rule: one title is a delayed reveal. The title and the deed each stand their reading
// time (0.5 s plus words at 2.8 a second, 1.6 to 4.5 s), a held beat (1 s; 0.4 s later and alone),
// then the name for 1.5 s. Solo flips it: the deed, the beat, then the title.
import { describe, expect, it } from "vitest";
import type { TitleLine, WireTitle, WireTitles } from "../titles/titlesWire";
import {
  buildSequence,
  cuesOf,
  nextAt,
  positionAt,
  press,
  readFor,
  sceneTime,
  SWELL,
  TIMING,
} from "./sequence";
import type { Sequence } from "./sequence";

const line = (text: string): TitleLine => ({ key: text, args: {} });
/** The test's "copy": a line's key is its words. */
const say = (l: TitleLine): string => l.key;

const title = (
  userIds: readonly string[],
  atSeconds: number,
  name: string,
  deed: string,
  cells: readonly number[] = [1, 2],
): WireTitle => ({
  kind: "k",
  userIds,
  atSeconds,
  cells,
  name: line(name),
  line: line(deed),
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
  // In playing order, the rarest last, whatever their moments.
  reveal: [
    title(
      ["ann"],
      120,
      "The proofreader",
      "For putting six wrong letters right.",
    ),
    title(
      ["ann", "bo", "cy"],
      500,
      "The potluck",
      "For 18 Across, one letter from each of them.",
    ),
    title([], 1400, "The hunt", "We found them in two minutes."),
    title(["bo"], 800, "The saboteur", "For wiping seven squares we’d solved."),
    title(["cy"], 1400, "The closer", "For the very last square, in 23 Down."),
  ],
};

const seqOf = (titles: WireTitles, beat: number = TIMING.beat): Sequence =>
  buildSequence({ titles, members: MEMBERS, nameOf, say, beat });

describe("the reveal plays in the server's order, the rarest last (ENDGAME.md 5.9; ENDGAME-SURFACE 2.8 rule 19, no ranking)", () => {
  it("keeps the order sent, never re-sorting by moment, person or squares", () => {
    expect(seqOf(ROOM).cards.map((c) => c.title)).toEqual([
      "The proofreader",
      "The potluck",
      "The hunt",
      "The saboteur",
      "The closer",
      "We solved it.",
    ]);
  });

  it("gives a moment that is the whole room's the same reveal, naming nobody", () => {
    const hunt = seqOf(ROOM).cards.find((c) => c.title === "The hunt")!;
    expect(hunt.kind).toBe("reveal");
    expect(hunt.steps.map((s) => s.step)).toEqual([
      "title",
      "deed",
      "beat",
      "name",
    ]);
    expect(hunt.userIds).toEqual([]);
    expect(hunt.shared).toBe(false);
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
      readFor("For wiping seven squares we’d solved."),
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

  it("ends on one line naming everyone, then rests: no room title and no bows", () => {
    const seq = seqOf(ROOM);
    expect(seq.cards.map((c) => c.kind)).toEqual([
      "reveal",
      "reveal",
      "reveal",
      "reveal",
      "reveal",
      "closing",
    ]);
    expect(seq.cards[5]!.userIds).toEqual(MEMBERS);
    expect(seq.restAt).toBeGreaterThan(seq.cards[5]!.end);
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

  it("closes a room that earned no title on everyone, with nothing before it", () => {
    const seq = seqOf({ reveal: [] });
    expect(seq.cards.map((c) => c.kind)).toEqual(["closing"]);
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
        reveal: [title(["june"], 9, "The sprinter", "For 14 squares.")],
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
    reveal: [title(["june"], 79, "The sprinter", "For 14 squares.")],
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
      Math.max(TIMING.name, readFor("The sprinter")),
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
