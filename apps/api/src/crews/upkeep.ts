// What crews do on a timer: delete the ones whose last person left thirty days ago (PROTOCOL.md section
// 12d; design/crews/ARCHITECTURE.md section 1). Their rooms stay. Two instances at once are safe, and so
// is a run that is cut short.
import type { Db } from "../db/client";
import { deleteEndedCrews } from "./repository";

export const ENDED_KEPT_MS = 30 * 24 * 60 * 60_000;
/** Rows changed in one statement, so none holds its locks for long. */
const BATCH = 100;

/** How many crews went. */
export async function tidyCrews(db: Db, now: Date): Promise<number> {
  return inBatches((limit) =>
    deleteEndedCrews(db, new Date(now.getTime() - ENDED_KEPT_MS), limit),
  );
}

async function inBatches(
  change: (limit: number) => Promise<number>,
): Promise<number> {
  let changed = 0;
  for (;;) {
    const some = await change(BATCH);
    changed += some;
    if (some < BATCH) return changed;
  }
}
