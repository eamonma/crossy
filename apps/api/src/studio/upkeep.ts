// What the Studio does on a timer: remove puzzles that have been in the trash for 30 days, with their
// versions (PROTOCOL.md section 12c, "The trash"). Each API instance runs it. Two at once are safe,
// and so is a run that is cut short: the next one goes on.
import type { Db } from "../db/client";
import { faultForLog } from "../http/fault";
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

/**
 * Do a job now and every hour, or as often as `everyMs` says, one run at a time. It answers with how
 * many rows it changed, and `name` is what the log calls it. The answer stops it.
 */
export function startUpkeep(
  work: () => Promise<number>,
  name = "Studio trash",
  everyMs = UPKEEP_EVERY_MS,
): () => void {
  let running = false;
  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      const changed = await work();
      if (changed > 0) console.log(`${name}: ${changed} rows tidied`);
    } catch (error) {
      console.error(`${name}: tidying failed:`, faultForLog(error));
    } finally {
      running = false;
    }
  };
  void run();
  const timer = setInterval(() => void run(), everyMs);
  return () => clearInterval(timer);
}
