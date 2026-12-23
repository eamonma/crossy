// `slop` on `GET /games/{id}` (PROTOCOL.md section 12e, "What changes elsewhere"). The games module reads
// this and nothing else of the folder: it reaches no letter and no code of the Studio's (INV-S10).
import { wordsShown } from "@crossy/protocol";
import type { GameSlop } from "@crossy/protocol";
import type { Db } from "../db/client";
import { askOfPuzzle } from "./repository";

/** Who asked for a puzzle Slop made, and for what, as one person in a room of it may read. */
export async function slopOf(
  db: Db,
  puzzleId: string,
  viewer: string,
): Promise<GameSlop | null> {
  const found = await askOfPuzzle(db, puzzleId);
  if (found === null) return null;
  const { ask, making, name, gone } = found;
  return {
    askId: ask.askId,
    level: ask.level,
    askedBy: gone ? null : { userId: ask.askedBy, name },
    ...wordsShown(ask, making, viewer === ask.askedBy),
  };
}
