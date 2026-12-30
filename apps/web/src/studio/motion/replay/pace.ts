// How long a replay stays on each step. Something new is held long enough to read, less the next
// time, and after that steps of its kind go by fast. A long stretch with nothing new has one length
// however many steps are in it.
import { BuildCode, GaveUp, TraceCode } from "@crossy/studio-desk";
import type { Run } from "./run";

/** The first time, the next, and so on, in milliseconds. */
const OPENING = 1500;
const FILL: Record<number, readonly number[]> = {
  [TraceCode.Pick]: [1700, 900, 500, 500],
  [TraceCode.Try]: [2100, 1200, 700, 700],
  [TraceCode.Dead]: [4200, 2400, 1500],
  [TraceCode.Undo]: [2400, 1300],
  // One that says something: the only word left goes in.
  [TraceCode.Refute]: [1900],
  [TraceCode.Spent]: [2300, 1200],
  [TraceCode.Restart]: [2800, 1600],
};
const BUILD: Record<number, readonly number[]> = {
  [BuildCode.Place]: [900, 800, 800],
  [BuildCode.Squares]: [1500, 700, 500, 400, 320, 260, 220, 200],
  [BuildCode.Trying]: [1500],
  [BuildCode.Chosen]: [2600],
};
const GAVE_UP: Record<number, readonly number[]> = {
  [GaveUp.CannotBeFilled]: [3400, 1600],
  [GaveUp.OutOfTime]: [2600],
  [GaveUp.NoPattern]: [2800],
  [GaveUp.MovedOn]: [2400],
};
/** The most the fast steps of a part take in all, and the most one of them does. */
const FAST_BUILD_MS = 9000;
const FAST_FILL_MS = 13_000;
const FAST_STEP_MS = 230;
/** The last words go in slowly enough to see. */
const LAST_WORDS = 5;
const LAST_WORD_MS = 520;
/** A step shorter than this is seen and not read. */
export const READABLE_MS = 420;

export interface Pace {
  /** By step: how long it is shown. */
  readonly cost: Float64Array;
  /** When this many steps are done: `due[0]` is the opening, `due[n]` when step n - 1 begins. */
  readonly due: Float64Array;
  readonly ms: number;
}

/** `cut`: with less motion the fast stretches are left out, not played. */
export function paceOf(run: Run, { cut = false } = {}): Pace {
  const { steps, lead } = run;
  const cost = new Float64Array(steps);
  const seen = new Map<string, number>();
  const last = new Set<number>();
  for (let s = steps - 1; s >= lead && last.size < LAST_WORDS; s--)
    if (run.codeAt(s) === TraceCode.Try) last.add(s);
  const fast: { build: number[]; fill: number[] } = { build: [], fill: [] };
  for (let s = 0; s < steps; s++) {
    if (!run.says(s)) continue;
    const build = run.isBuild(s);
    const code = run.codeAt(s);
    if (!build && code === TraceCode.End) continue;
    const reason = build ? run.build!.stepAt(s).reason : 0;
    const times = build ? (GAVE_UP[reason] ?? BUILD[code]) : FILL[code];
    const kind = `${build} ${code} ${reason}`;
    const nth = seen.get(kind) ?? 0;
    seen.set(kind, nth + 1);
    cost[s] = times?.[nth] ?? (last.has(s) ? LAST_WORD_MS : 0);
    if (cost[s] === 0) (build ? fast.build : fast.fill).push(s);
  }
  for (const [some, most] of [
    [fast.build, FAST_BUILD_MS],
    [fast.fill, FAST_FILL_MS],
  ] as const) {
    const each = cut ? 0 : Math.min(FAST_STEP_MS, most / some.length);
    for (const s of some) cost[s] = each;
  }
  const due = new Float64Array(steps + 2);
  due[1] = OPENING;
  for (let s = 0; s < steps; s++) due[s + 2] = due[s + 1]! + cost[s]!;
  return { cost, due, ms: due[steps + 1]! };
}
