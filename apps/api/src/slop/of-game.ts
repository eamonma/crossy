// `slop` on `GET /games/{id}` (PROTOCOL.md section 12e, "What changes elsewhere") and on a crew's puzzles
// (section 12d). The games module reads this and nothing else of the folder: it reaches no letter and no
// code of the Studio's (INV-S10).
import { wordsShown } from "@crossy/protocol";
import type { GameSlop } from "@crossy/protocol";
import type { Db } from "../db/client";
import { asksOfPuzzles } from "./repository";

/**
 * Who asked for each of these puzzles, and for what, as one person in a room of it or in its crew may
 * read. By puzzle, and one Slop did not make is left out.
 */
export async function slopsOf(
  db: Db,
  puzzleIds: readonly string[],
  viewer: string,
): Promise<ReadonlyMap<string, GameSlop>> {
  const found = await asksOfPuzzles(db, [...new Set(puzzleIds)]);
  return new Map(
    found.map(({ ask, making, name, gone }) => [
      ask.puzzleId!,
      {
        askId: ask.askId,
        level: ask.level,
        askedBy: gone ? null : { userId: ask.askedBy, name },
        ...wordsShown(ask, making, viewer === ask.askedBy),
      },
    ]),
  );
}

/** The same for one puzzle, or null. */
export const slopOf = async (
  db: Db,
  puzzleId: string,
  viewer: string,
): Promise<GameSlop | null> =>
  (await slopsOf(db, [puzzleId], viewer)).get(puzzleId) ?? null;
