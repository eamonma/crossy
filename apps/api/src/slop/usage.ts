// What an account has used of its Slop puzzles, for `GET /me/usage` (PROTOCOL.md section 12f). An ask is held
// to the same count (limits.ts).
import { countOf } from "@crossy/protocol";
import type { Limited } from "../plans/routes";
import { allowanceOf } from "./allowance";
import { puzzlesAskedSince, puzzlesCounted } from "./repository";

export const slopPuzzlesUsage: Limited = async (db, userId, account, now) => {
  if (!account.features.includes("slop")) return null;
  const allowance = allowanceOf(account);
  if (allowance === null) return null;
  const { puzzles: limit, since } = allowance;
  const { startedAt, resetsAt, lastUsedAt, left } = countOf(
    limit,
    { since, uses: await puzzlesCounted(db, userId, since) },
    now,
  );
  return {
    name: "slopPuzzles",
    ...limit,
    left,
    resetsAt: resetsAt?.toISOString() ?? null,
    lastUsedAt: lastUsedAt?.toISOString() ?? null,
    puzzles:
      startedAt === null ? [] : await puzzlesAskedSince(db, userId, startedAt),
  };
};
