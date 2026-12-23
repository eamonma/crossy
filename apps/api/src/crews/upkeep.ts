// What crews do on a timer: delete the ones whose last person left thirty days ago, and mark as said the
// invitations with nothing left to say (PROTOCOL.md section 12d; design/crews/ARCHITECTURE.md section 1).
// A crew's rooms stay. Two instances at once are safe, and so is a run that is cut short.
import { QUESTION_KEPT_MS } from "@crossy/protocol";
import type { Db } from "../db/client";
import { markSaid } from "./invitation-rows";
import { deleteEndedCrews } from "./repository";

export const ENDED_KEPT_MS = 30 * 24 * 60 * 60_000;
/** Rows changed in one statement, so none holds its locks for long. */
const BATCH = 100;

/** How many rows changed. */
export async function tidyCrews(db: Db, now: Date): Promise<number> {
  const ago = (ms: number): Date => new Date(now.getTime() - ms);
  const crews = await inBatches((limit) =>
    deleteEndedCrews(db, ago(ENDED_KEPT_MS), limit),
  );
  const said = await inBatches((limit) =>
    markSaid(db, ago(QUESTION_KEPT_MS), now, limit),
  );
  return crews + said;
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
