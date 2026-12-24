// Reading `GET /me/usage` on a client. Forgiving (section 14): a limit this build has no name for is left
// out, and a puzzle that does not read is left out of its limit.
import {
  attempt,
  check,
  fields,
  isCount,
  isFlag,
  isText,
  isTexts,
  isTime,
  mask,
  orNull,
  rows,
  Unreadable,
} from "../reading";
import { LIMIT_NAMES, PLANS } from "./limits";
import type { LimitName, Plan } from "./limits";
import type { LimitUsage, Usage, UsedPuzzle } from "./wire";

const isPlan = (v: unknown): v is Plan => PLANS.includes(v as Plan);
const isLimit = (v: unknown): v is LimitName =>
  LIMIT_NAMES.includes(v as LimitName);

function puzzle(value: unknown): UsedPuzzle {
  const o = fields(value);
  const lines = check(o.mask, isTexts);
  if (lines.length === 0) throw new Unreadable();
  return {
    gameId: check(o.gameId, isText),
    title: check(o.title, orNull(isText)),
    mask: mask(lines, lines.length, lines[0]!.length),
  };
}

function limit(value: unknown): LimitUsage {
  const o = fields(value);
  return {
    name: check(o.name, isLimit),
    count: check(o.count, isCount),
    hours: check(o.hours, isCount),
    left: check(o.left, isCount),
    resetsAt: check(o.resetsAt, orNull(isTime)),
    lastUsedAt: check(o.lastUsedAt, orNull(isTime)),
    puzzles: o.puzzles === null ? null : rows(o.puzzles, puzzle),
  };
}

export function readUsage(value: unknown): Usage | null {
  return attempt(() => {
    const o = fields(value);
    return {
      plan: check(o.plan, isPlan),
      limits: rows(o.limits, limit),
      card: check(o.card, isFlag),
    };
  });
}
