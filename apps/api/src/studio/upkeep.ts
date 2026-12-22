// What the Studio does on a timer: remove puzzles that have been in the trash for 30 days, with their
// versions (PROTOCOL.md section 12c, "The trash"). Each API instance runs it. Two at once are safe,
// and so is a run that is cut short: the next one goes on.
import type { Db } from "../db/client";
import { faultForLog } from "./errors";
import { deleteOldTrash } from "./repository";

const TRASH_KEPT_MS = 30 * 24 * 60 * 60_000;
/** Puzzles deleted in one statement, so none holds its locks for long. */
const BATCH = 100;
export const UPKEEP_EVERY_MS = 60 * 60_000;

/** How many puzzles went. */
export async function purgeTrash(db: Db, now: Date): Promise<number> {
  const before = new Date(now.getTime() - TRASH_KEPT_MS);
  let purged = 0;
  for (;;) {
    const gone = await deleteOldTrash(db, before, BATCH);
    purged += gone;
    if (gone < BATCH) return purged;
  }
}

/** Purge now and every hour, one run at a time. The answer stops it. */
export function startUpkeep(purge: () => Promise<number>): () => void {
  let running = false;
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      const purged = await purge();
      if (purged > 0) console.log(`Studio trash: ${purged} puzzles purged`);
    } catch (error) {
      console.error("Studio trash purge failed:", faultForLog(error));
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => void run(), UPKEEP_EVERY_MS);
  return () => clearInterval(timer);
}
