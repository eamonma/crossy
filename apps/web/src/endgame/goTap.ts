// Story's replay as a small state machine, with the row tap the owner decided on 2026-12-12 and
// nothing has built yet: a tap on a row plays that go from its start (the board jumps to the go's
// before-state and plays forward at Story's pace, capped about GO_CAP seconds a go), then pauses at
// the go's end. Play continues from there to the word's end.
//
//   the same row, its go playing      skip to the go's end and hold there
//   the same row, held at its end     replay the go
//   another row                       start that go
//   Reduced Motion                    land at the go's end, nothing runs
//
// One reading this adds: a row tapped while the word's own replay is inside that row's go counts
// as "its go playing", so it skips to the row's end too.
//
// Times are play seconds (the caller's clock already scaled by speed and the hold). Pure.
import { rowAtStep } from "./wordStory";
import type { SteadyClock, StoryRow } from "./wordStory";
import type { WordStory } from "./wordStory";

/** The most a tapped go plays for, in play seconds. */
export const GO_CAP = 2;

export type Replay =
  /** Still at `step`; `held` is the row whose end a row tap left it on. */
  | { kind: "rest"; step: number; held: number | null }
  /** The word's own replay, from `from` to its end. */
  | { kind: "word"; from: number; t0: number }
  /** One row's go, from its before-state to its end, then a hold. */
  | {
      kind: "go";
      row: number;
      from: number;
      to: number;
      t0: number;
      step: number;
      beat: number;
    };

export interface GoPlan {
  step: number;
  beat: number;
  duration: number;
}

/** A row's go at Story's pace, scaled down evenly when it would run past GO_CAP. */
export function goPlan(row: StoryRow, clock: SteadyClock): GoPlan {
  const plain = clock.lands(row.from, row.to);
  const long = plain[plain.length - 1] ?? 0;
  const f = long > GO_CAP ? GO_CAP / long : 1;
  return { step: clock.step * f, beat: clock.beat * f, duration: long * f };
}

function landsOf(r: Replay, clock: SteadyClock): number[] {
  if (r.kind === "go") return clock.lands(r.from, r.to, r.step, r.beat);
  if (r.kind === "word") return clock.lands(r.from);
  return [];
}

/** Keystrokes landed at `now`. */
export function stepOf(r: Replay, now: number, clock: SteadyClock): number {
  if (r.kind === "rest") return r.step;
  const elapsed = now - r.t0;
  return r.from + landsOf(r, clock).filter((t) => t <= elapsed + 1e-9).length;
}

/** The playhead at `now` as a position, the next keystroke's travel included. A word run's
 * closing step carries it past the count (the tape's last bar). */
export function headOf(
  r: Replay,
  now: number,
  clock: SteadyClock,
  count: number,
): number {
  if (r.kind === "rest")
    return r.step >= count && count > 0 ? count + 1 : r.step;
  const elapsed = now - r.t0;
  if (r.kind === "word") return clock.head(elapsed, r.from);
  const lands = landsOf(r, clock);
  const landed = lands.filter((t) => t <= elapsed + 1e-9).length;
  if (landed >= lands.length) return r.to;
  const before = landed === 0 ? 0 : (lands[landed - 1] as number);
  const next = lands[landed] as number;
  const f = next > before ? (elapsed - before) / (next - before) : 1;
  return r.from + landed + Math.min(1, Math.max(0, f));
}

/** The row marked as now, from the step. A step names the go holding the last keystroke landed,
 * which is right everywhere but at the start of a run: a run from `from` has landed nothing of
 * its own yet, and `from` still ends the previous go, so the step alone names the row above the
 * one playing. Until a run lands its first keystroke, it stands in the row of that keystroke. */
export function markedRow(
  r: Replay,
  step: number,
  rows: readonly StoryRow[],
  story: WordStory,
): number | null {
  const from = r.kind === "rest" ? null : r.from;
  if (from !== null && step <= from && from < story.keys.length)
    return rowAtStep(rows, story, from + 1);
  return rowAtStep(rows, story, step);
}

export function running(r: Replay): boolean {
  return r.kind !== "rest";
}

/** A run that has played out becomes rest: a go holds at its end, the word at its last step. */
export function settle(
  r: Replay,
  now: number,
  clock: SteadyClock,
  count: number,
): Replay {
  if (r.kind === "go") {
    const lands = landsOf(r, clock);
    const end = lands[lands.length - 1] ?? 0;
    return now - r.t0 >= end - 1e-9
      ? { kind: "rest", step: r.to, held: r.row }
      : r;
  }
  if (r.kind === "word")
    return now - r.t0 >= clock.duration(r.from) - 1e-9
      ? { kind: "rest", step: count, held: null }
      : r;
  return r;
}

export interface TapContext {
  rows: readonly StoryRow[];
  clock: SteadyClock;
  count: number;
  reduced: boolean;
  story?: WordStory;
}

function startGo(row: number, now: number, ctx: TapContext): Replay {
  const r = ctx.rows[row] as StoryRow;
  if (ctx.reduced) return { kind: "rest", step: r.to, held: row };
  const plan = goPlan(r, ctx.clock);
  return {
    kind: "go",
    row,
    from: r.from,
    to: r.to,
    t0: now,
    step: plan.step,
    beat: plan.beat,
  };
}

/** A tap on row `row` at `now`. */
export function tapRow(
  r: Replay,
  row: number,
  now: number,
  ctx: TapContext,
): Replay {
  const target = ctx.rows[row];
  if (target === undefined) return r;
  const live = settle(r, now, ctx.clock, ctx.count);
  if (live.kind === "go" && live.row === row)
    return { kind: "rest", step: target.to, held: row };
  if (live.kind === "word") {
    const step = stepOf(live, now, ctx.clock);
    const inRow = ctx.story
      ? rowAtStep(ctx.rows, ctx.story, step)
      : ctx.rows.findIndex((x) => step - 1 >= x.from && step - 1 < x.to);
    if (inRow === row) return { kind: "rest", step: target.to, held: row };
  }
  if (live.kind === "rest" && live.held === row && live.step === target.to)
    return startGo(row, now, ctx);
  return startGo(row, now, ctx);
}

/** Play: from where it rests, or from the top when the word stands whole. */
export function play(r: Replay, now: number, count: number): Replay {
  if (r.kind !== "rest") return r;
  return { kind: "word", from: r.step >= count ? 0 : r.step, t0: now };
}

/** Pause: hold the keystrokes landed. */
export function pause(r: Replay, now: number, clock: SteadyClock): Replay {
  if (r.kind === "rest") return r;
  return { kind: "rest", step: stepOf(r, now, clock), held: null };
}
