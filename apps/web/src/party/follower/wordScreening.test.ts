// A word shown on the party TV, screened (brand log 2026-12-15, Lifted): its tries replayed at the
// TV's own pace, wrong letters in the typist's colour, erasures struck, the finished word held.
import { describe, expect, it } from "vitest";
import { buildPlayLog } from "../../endgame/playLog";
import type { Keystroke } from "../../endgame/wire";
import { WordStory } from "../../endgame/wordStory";
import {
  SCREENING,
  facesAt,
  firstWrongMs,
  frameAt,
  ownersInOrder,
  screenWord,
  standingFaces,
} from "./wordScreening";

const k = (
  cell: number,
  userId: string,
  value: string | null,
  atSeconds: number,
  correct: boolean,
  first = false,
): Keystroke => ({ cell, userId, value, atSeconds, correct, first });

// A three-square word: Ivo types two wrong letters, Mara erases one, then both finish it.
const CELLS = [10, 11, 12];
const KEYS: Keystroke[] = [
  k(10, "ivo", "N", 1, true, true),
  k(11, "ivo", "X", 2, false),
  k(12, "ivo", "Q", 3, false),
  k(12, "mara", null, 40, false),
  k(11, "mara", "E", 41, true, true),
  k(12, "ivo", "W", 90, true, true),
];

/** A word's parts as the phone's Story cuts them (EndgamePlayer.partsOf), screened. */
const screen = (keys: readonly Keystroke[], cells: readonly number[]) =>
  screenWord({ story: new WordStory(keys, cells, null), word: { cells } });

describe("the TV screens the phone's own story of a word", () => {
  it("screenWord paces the parts it is given and cuts no story of its own", () => {
    const story = new WordStory(KEYS, CELLS, 95);
    const s = screenWord({ story, word: { cells: CELLS } });
    expect(s.story).toBe(story);
    expect(s.keys).toBe(story.keys);
    expect(s.cells).toEqual(CELLS);
  });
});

describe("the TV screens a word's tries", () => {
  it("before the first try every square is empty", () => {
    const s = screen(KEYS, CELLS);
    expect(facesAt(s, 0).every((f) => f.k === "empty")).toBe(true);
  });

  it("a wrong try shows in the typist's colour, marked wrong", () => {
    const s = screen(KEYS, CELLS);
    expect(facesAt(s, 2)[1]).toMatchObject({
      k: "letter",
      letter: "X",
      correct: false,
      by: "ivo",
    });
  });

  it("an erasure shows the struck letter for a moment, then the empty square", () => {
    // Nothing lands in the third square after Mara's erasure.
    const s = screen(
      [
        ...KEYS.slice(0, 5),
        k(10, "mara", "N", 42, true),
        k(10, "ivo", "N", 43, true),
      ],
      CELLS,
    );
    expect(facesAt(s, 4)[2]).toMatchObject({
      k: "erased",
      letter: "Q",
      by: "mara",
    });
    expect(facesAt(s, 4 + SCREENING.eraseLinger - 1)[2]).toMatchObject({
      k: "erased",
    });
    expect(facesAt(s, 4 + SCREENING.eraseLinger)[2]).toEqual({ k: "empty" });
  });

  it("the finished word wears each square's owner, whoever typed its standing letter", () => {
    const s = screen(
      [...KEYS, k(10, "mara", "N", 95, true)], // a correct retype by someone else
      CELLS,
    );
    const done = facesAt(s, s.keys.length);
    expect(done.map((f) => (f.k === "letter" ? f.letter : ""))).toEqual([
      "N",
      "E",
      "W",
    ]);
    expect(done.map((f) => (f.k === "letter" ? f.by : ""))).toEqual([
      "ivo",
      "mara",
      "ivo",
    ]);
  });

  it("the newest keystroke's square is marked fresh", () => {
    const s = screen(KEYS, CELLS);
    expect(facesAt(s, 2).map((f) => f.k !== "empty" && f.fresh)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it("names the people who own its squares, once each, in square order", () => {
    expect(ownersInOrder(screen(KEYS, CELLS))).toEqual(["ivo", "mara"]);
  });
});

describe("the TV paces the word itself (no time on the wire)", () => {
  it("opens, clears, replays every try, then holds the finished word", () => {
    const s = screen(KEYS, CELLS);
    expect(frameAt(s, 0, {}).phase).toBe("opening");
    expect(frameAt(s, SCREENING.openMs + 1, {}).phase).toBe("lead");
    const triesAt = SCREENING.openMs + SCREENING.leadMs;
    expect(frameAt(s, triesAt + 1, {}).phase).toBe("tries");
    const held = frameAt(s, triesAt + s.triesMs + 1, {});
    expect(held).toMatchObject({ phase: "held", step: KEYS.length });
  });

  it("the replay's length is bounded whatever the solve clock said", () => {
    const long = Array.from({ length: 200 }, (_, i) =>
      k(10 + (i % 3), "ivo", i % 2 ? "A" : null, i * 400, false),
    );
    expect(screen(long, CELLS).triesMs).toBeLessThanOrEqual(
      SCREENING.cap * 1000 + 1,
    );
  });

  it("sent again, it skips the opening and replays the tries", () => {
    const s = screen(KEYS, CELLS);
    expect(frameAt(s, 0, { again: true }).phase).toBe("lead");
  });

  it("under Reduce Motion it cuts open: no travelling, the tries still replay", () => {
    const s = screen(KEYS, CELLS);
    const f = frameAt(s, 0, { reduced: true });
    expect(f.open).toBe(1);
    expect(f.phase).not.toBe("opening");
    const triesAt = SCREENING.leadMs;
    expect(frameAt(s, triesAt + s.triesMs / 2, { reduced: true }).step).toBe(
      frameAt(s, SCREENING.openMs + triesAt + s.triesMs / 2, {}).step,
    );
  });

  it("finds a moment with a wrong letter standing, for the stills", () => {
    const s = screen(KEYS, CELLS);
    const ms = firstWrongMs(s, {});
    expect(ms).not.toBeNull();
    const f = frameAt(s, ms as number, {});
    expect(facesAt(s, f.step).some((x) => x.k === "letter" && !x.correct)).toBe(
      true,
    );
  });
});

describe("the word as the paused board holds it, and its keystrokes in the play", () => {
  const log = buildPlayLog({
    durationSeconds: 100,
    events: [
      ...KEYS.slice(0, 3),
      k(40, "sena", "Z", 3.5, true, true),
      ...KEYS.slice(3),
    ],
    rows: [],
  });

  it("shows each square as the board stands at the position, before the screening clears it", () => {
    // Four keystrokes landed: N, the wrong X and Q, and a letter elsewhere.
    expect(standingFaces(log, CELLS, 4)).toEqual([
      { k: "letter", letter: "N", correct: true, by: "ivo", fresh: false },
      { k: "letter", letter: "X", correct: false, by: "ivo", fresh: false },
      { k: "letter", letter: "Q", correct: false, by: "ivo", fresh: false },
    ]);
    // After Mara erased the third square it stands empty.
    expect(standingFaces(log, CELLS, 5)[2]).toEqual({ k: "empty" });
  });
});
