// A word shown on the party TV, screened (brand log 2026-12-15, Lifted): its tries replayed at the
// TV's own pace, wrong letters in the typist's colour, erasures struck, the finished word held.
import { describe, expect, it } from "vitest";
import { buildPlayLog } from "../../endgame/playLog";
import type { Keystroke } from "../../endgame/wire";
import { STORY, SteadyClock, WordStory } from "../../endgame/wordStory";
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

/** A word's parts as the phone's Story cuts and paces them (EndgamePlayer.partsOf). */
const partsOf = (keys: readonly Keystroke[], cells: readonly number[]) => {
  const story = new WordStory(keys, cells, null);
  return { story, clock: new SteadyClock(story), word: { cells } };
};

/** A word's parts, screened. */
const screen = (keys: readonly Keystroke[], cells: readonly number[]) =>
  screenWord(partsOf(keys, cells));

describe("the TV screens the phone's own story of a word", () => {
  it("screenWord paces the parts it is given and cuts no story of its own", () => {
    const story = new WordStory(KEYS, CELLS, 95);
    const s = screenWord({
      story,
      clock: new SteadyClock(story),
      word: { cells: CELLS },
    });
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

// ENDGAME-SURFACE.md section 5, "Steady replay": every keystroke takes WORD_STEP, a change of go
// GO_BEAT more, and a replay past WORD_CAP takes a shorter step for the whole of it, down to
// WORD_FLOOR. The phones and the web's Story play a word on that clock; so does the TV.
describe("Story's steady replay: the TV's word keeps the phone's pace", () => {
  /** Ivo and Mara trading a long word back and forth: twenty goes, sixty keystrokes. */
  const LONG: Keystroke[] = Array.from({ length: 60 }, (_, i) =>
    k(
      CELLS[i % 3] as number,
      Math.floor(i / 3) % 2 === 0 ? "ivo" : "mara",
      "ABC"[i % 3] as string,
      i,
      true,
    ),
  );
  const triesAt = SCREENING.openMs + SCREENING.leadMs;

  /** The step the TV shows `seconds` into its tries. */
  const stepAt = (s: ReturnType<typeof screen>, seconds: number) =>
    frameAt(s, triesAt + seconds * 1000, {}).step;

  it("WORD_STEP and GO_BEAT: each try lands when Story lands it", () => {
    const parts = partsOf(KEYS, CELLS);
    const s = screenWord(parts);
    expect(parts.clock.step).toBe(STORY.wordStep);
    expect(parts.clock.beat).toBe(STORY.goBeat);
    parts.clock.lands(0).forEach((t, i) => {
      expect(stepAt(s, t - 0.01)).toBe(i);
      expect(stepAt(s, t + 0.01)).toBe(i + 1);
    });
  });

  it("the word holds once Story's replay of it is over, its closing step included", () => {
    const parts = partsOf(KEYS, CELLS);
    const s = screenWord(parts);
    const end = parts.clock.duration(0);
    expect(s.triesMs).toBeCloseTo(end * 1000, 6);
    expect(frameAt(s, triesAt + end * 1000 - 10, {}).phase).toBe("tries");
    expect(frameAt(s, triesAt + end * 1000 + 10, {}).phase).toBe("held");
  });

  it("WORD_CAP: a long word takes Story's shorter step and lands every keystroke before it holds", () => {
    const parts = partsOf(LONG, CELLS);
    const s = screenWord(parts);
    expect(parts.clock.step).toBeLessThan(STORY.wordStep);
    const lands = parts.clock.lands(0);
    const last = lands[lands.length - 1] as number;
    expect(last).toBeCloseTo(STORY.wordCap, 6);
    expect(stepAt(s, last - 0.01)).toBe(LONG.length - 1);
    expect(frameAt(s, triesAt + (last - 0.01) * 1000, {}).phase).toBe(
      "tries",
    );
    expect(stepAt(s, last + 0.01)).toBe(LONG.length);
  });

  it("WORD_FLOOR: a word too long for the cap at the floor still plays every keystroke, never cut short", () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      k(10 + (i % 3), "ivo", i % 2 ? "A" : null, i * 400, false),
    );
    const parts = partsOf(many, CELLS);
    const s = screenWord(parts);
    expect(parts.clock.step).toBe(STORY.wordFloor);
    const lands = parts.clock.lands(0);
    expect(s.triesMs).toBeCloseTo(parts.clock.duration(0) * 1000, 6);
    lands.forEach((t, i) => {
      expect(stepAt(s, t - 0.001)).toBe(i);
    });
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
