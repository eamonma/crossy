// Where the party TV's board stands still on a moment (ENDGAME-SURFACE.md 2.8, "The TV stages"):
// on the wrong state, before it is put right, for a wrong letter, a writing over and a check, and
// for no other kind. Synthetic logs only.
import { describe, expect, it } from "vitest";
import { buildPlayLog } from "./playLog";
import { STILL_KINDS, stillAt } from "./still";
import type { Keystroke, WirePick } from "./wire";

type Key = Partial<Keystroke> & { cell: number };
function logOf(keys: Key[]) {
  let t = 1;
  const events: Keystroke[] = keys.map((k, i) => {
    if (i > 0) t += 1;
    return {
      userId: "a",
      value: "A",
      correct: true,
      first: true,
      atSeconds: t,
      ...k,
    };
  });
  return buildPlayLog({ durationSeconds: t, events, rows: [] });
}

const pick = (kind: string, at: number, cells: number[]): WirePick => ({
  slot: kind,
  kind,
  atSeconds: at,
  playFromSeconds: Math.max(0, at - 3),
  cells,
  sentences: [],
});

describe("where the TV's board stands still (2.8)", () => {
  it("names the three kinds that show a wrong state, and no other", () => {
    expect([...STILL_KINDS].sort()).toEqual(
      ["check", "written-over", "wrong-letter"].sort(),
    );
  });

  it("a wrong letter: on the board as it stood just before the letter was put right", () => {
    const log = logOf([
      { cell: 0 },
      { cell: 9, value: "X", correct: false, first: false },
      { cell: 1 },
      { cell: 2 },
      { cell: 9, userId: "b" },
      { cell: 3 },
    ]);
    const at = log.events[4]!.atSeconds;
    // Four keystrokes landed: the X stands in square 9, the fix has not landed yet.
    expect(stillAt(pick("wrong-letter", at, [9]), log)).toBe(4);
    expect(log.standing(9, 4)?.correct).toBe(false);
  });

  it("a writing over: once the last square is written over, before any is put back", () => {
    const log = logOf([
      { cell: 0 },
      { cell: 1 },
      { cell: 0, userId: "b", value: null, correct: false, first: false },
      { cell: 1, userId: "b", value: "Q", correct: false, first: false },
      { cell: 7 },
      { cell: 0, first: false },
      { cell: 1, first: false },
    ]);
    const at = log.events[3]!.atSeconds;
    expect(stillAt(pick("written-over", at, [0, 1]), log)).toBe(4);
  });

  it("a check: as the vote marks the board, before a marked square is put right", () => {
    const log = logOf([
      { cell: 0 },
      { cell: 1, value: "X", correct: false, first: false },
      { cell: 2 },
      { cell: 3 },
      { cell: 1, first: true },
    ]);
    const at = log.events[3]!.atSeconds;
    expect(stillAt(pick("check", at, [1]), log)).toBe(4);
  });

  it("every other kind never stands still: a run, a silence, the opening, the finish, a vote, a kind never heard of", () => {
    const log = logOf(
      Array.from({ length: 12 }, (_, i) => ({ cell: i })) as Key[],
    );
    const at = log.events[6]!.atSeconds;
    for (const kind of [
      "run",
      "silence",
      "no-placement",
      "first-letter",
      "last-square",
      "vote",
      "traded",
      "brand-new",
    ])
      expect(stillAt(pick(kind, at, [6]), log)).toBeNull();
  });

  it("a wrong letter the log never shows standing has nothing to stand still on", () => {
    const log = logOf([{ cell: 0 }, { cell: 1 }, { cell: 2 }]);
    expect(
      stillAt(pick("wrong-letter", log.events[2]!.atSeconds, [2]), log),
    ).toBeNull();
  });
});
