// The slow cooker, the slow burn, the veto and the blitz lift squares (design/post-game/ENDGAME.md
// 5.9; vectors/endgame/titles/detect.json): each sitting's first, the longest sitting's first and
// last, the wrong ones standing when the check was voted down, and the run's first and last. Each is
// the room's moment: its squares rise as bisque through its card and, by ruling 51, leave no tile at
// rest. Its animal stands by its last square, and a veto with nothing wrong stays squareless.
import { describe, expect, it } from "vitest";
import { ANIMALS, ANIMAL_KINDS } from "./animals";
import { nameTagAt } from "./ease";
import { CAST, colorOf, nameOf } from "./fixture.test-util";
import { restTiles, tilesOf } from "./glaze";
import type { SaidTitle } from "./reader";
import { boardOf, restSpots } from "./restSpots";
import { TIMING, buildSequence, positionAt } from "./sequence";

const room = (kind: string, cells: number[], name: string): SaidTitle => ({
  kind,
  userIds: [],
  atSeconds: 54,
  cells,
  name,
  line: "A line.",
});

// On a 5 by 5 board.
const SLOW_COOKER = room("slow-cooker", [0, 6, 12, 18], "The slow cooker");
const SLOW_BURN = room("slow-burn", [5, 23], "The slow burn");
const VETO = room("veto", [3, 11], "The veto");
const BLITZ = room("blitz", [7, 13], "The blitz");
const FOUR = [SLOW_COOKER, SLOW_BURN, VETO, BLITZ];

describe("the room's moments light their squares", () => {
  it("say they have squares in the manifest", () => {
    for (const t of FOUR)
      expect(ANIMALS.kinds[t.kind]!.squares, t.kind).toBe(true);
  });

  it.each(FOUR.map((t) => [t.kind, t] as const))(
    "%s lifts exactly its squares through its card, in bisque, and rests no tile (ruling 51)",
    (_, title) => {
      const seq = buildSequence({
        titles: [title],
        solo: false,
        beat: TIMING.beat,
        first: TIMING.liveFirst,
        closing: "We solved the puzzle.",
        cast: CAST,
        nameOf,
      })!;
      const card = seq.cards.find((c) => c.kind === "reveal")!;
      const beat = card.steps.find((s) => s.step === "beat")!;
      const t = (beat.start + beat.end) / 2;
      const up = tilesOf({
        seq,
        pos: positionAt(seq, t),
        t,
        reduced: false,
        colorOf,
      });
      expect(up.map((x) => x.cell)).toEqual(title.cells);
      for (const x of up) {
        expect(x.lift).toBe(1);
        expect(x.colors).toEqual([]);
      }
      expect(restTiles([title], colorOf)).toEqual([]);
    },
  );

  it("stands each animal by its last square; a veto with nothing wrong takes the middle", () => {
    const board = boardOf(["#AAAA", "AAAAA", "AAAAA", "AAAAA", "AAAA#"]);
    const has = (k: string) => ANIMAL_KINDS.has(k);
    // The run's first square, 1, is beside 0; its last, 22, is nearer 24.
    expect(restSpots(board, [{ ...BLITZ, cells: [1, 22] }], has)).toEqual([
      { block: 24 },
    ]);
    // Squareless: the middle, a tie between 0 and 24 that goes to the lower square.
    expect(restSpots(board, [{ ...VETO, cells: [] }], has)).toEqual([
      { block: 0 },
    ]);
  });

  it("names the room in the band when the squares run from the top rows to the bottom", () => {
    // The slow cooker's sittings reach row 3 of 5 from row 0: under them, on row 4.
    expect(nameTagAt(SLOW_COOKER.cells, 5, 5)).toEqual({
      x: 2,
      row: 4,
      below: true,
    });
    // The slow burn's last square is on the bottom row: no room left, so the band.
    expect(nameTagAt(SLOW_BURN.cells, 5, 5)).toBeNull();
  });
});
