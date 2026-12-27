// What asks do on a timer: delete the ones nobody can use any more, the puzzle over or either person gone, and
// the switches of rooms that are over (PROTOCOL.md section 12h, "How long"). No read has shown one since the
// moment it stopped standing, so this is only so that nothing is kept. Two instances at once are safe, and so
// is a run that is cut short.
import type { Db } from "../db/client";
import { dropSpentAsks, dropSpentMutes } from "./repository";

/** Rows deleted in one statement, so none holds its locks for long. */
const BATCH = 100;

/** How many rows went. */
export async function tidyAsks(db: Db): Promise<number> {
  let gone = 0;
  for (const drop of [dropSpentAsks, dropSpentMutes])
    for (;;) {
      const some = await drop(db, BATCH);
      gone += some;
      if (some < BATCH) break;
    }
  return gone;
}
