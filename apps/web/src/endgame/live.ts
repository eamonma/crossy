// A moment told while it happens (design/post-game/ENDGAME-SURFACE.md 2.8, "Called live"). The
// picker sends where a moment landed (`atSeconds`), where its lead-in starts and its squares;
// this reads the keystrokes for where its own stretch began, what its count follows as play
// passes, and the squares it puts right after. Pure: a pick and the log in, positions out.
//
// Presentation only. The sentence a moment says once its event is over is exactly what was
// sent; while it happens, its first sentence counts up to it and never past it. Which moment
// is told, and what it says in the end, stay the server's.
//
// It reads a pick's `kind` to know what kind of stretch to look for, and nothing else: a kind
// it does not know is an instant, told as it lands. A beat is an instant whatever its kind.
import type { PlayLog } from "./playLog";
import { isBeat } from "./wire";
import type { WirePick, WireSentence } from "./wire";

/** Where a moment opens and what it follows, in positions (keystrokes landed). */
export interface Live {
  /** The position the moment opens at: its first keystroke landing, or for a silence, the quiet
   * beginning. An instant opens where it lands. */
  readonly open: number;
  /** Keystrokes (by index) its count follows, in order. */
  readonly steps: readonly number[];
  /** The square each step lit, when the steps are the moment's own squares; else empty. */
  readonly stepCells: readonly number[];
  /** Solve seconds its stretch began at: the span it states ticks from here. */
  readonly fromSeconds: number;
  /** A silence: it opens as the board goes quiet, before the keystroke that breaks it. */
  readonly quiet: boolean;
  /** The position at which every square it broke stands right again, or null. */
  readonly mend: number | null;
  /** The keystrokes (by index) that put each of its squares right again, in order. */
  readonly mends: readonly number[];
}

const EPS = 1e-9;

/** QUIET_COUNT: the share of a silence's rest in which its span counts up and lands. For what is
 * left of the rest the figure stands still, so it can be read while the board is quiet. */
export const QUIET_COUNT = 0.6;

/** How much of a silence has been counted `f` of the way through its rest: ease-out, whole from
 * QUIET_COUNT on. The line's span and the room's clock both read it. */
export function quietShare(f: number): number {
  const inv = 1 - Math.min(1, Math.max(0, f) / QUIET_COUNT);
  return 1 - inv * inv * inv;
}

/** Sentences about the mend: said once the squares stand right again. */
const MENDS = new Set([
  "writtenOver.rightAgain",
  "writtenOver.wrongFor",
  "check.marked",
  "wiped.back",
  "check.rightLater",
]);

const instant = (open: number, at: number): Live => ({
  open,
  steps: [],
  stepCells: [],
  fromSeconds: at,
  quiet: false,
  mend: null,
  mends: [],
});

/** From position `close` on, the keystrokes that put `cells` right again, and the position at
 * which all of them stand right together. None, if they never do. */
function mendOf(
  cells: readonly number[],
  log: PlayLog,
  close: number,
): { mend: number | null; mends: number[] } {
  if (cells.length === 0) return { mend: null, mends: [] };
  const right = new Map<number, boolean>();
  for (const c of cells) right.set(c, log.standing(c, close)?.correct === true);
  let broken = [...right.values()].filter((ok) => !ok).length;
  if (broken === 0) return { mend: null, mends: [] };
  const mends: number[] = [];
  for (let k = close; k < log.count; k++) {
    const e = log.events[k]!;
    const was = right.get(e.cell);
    if (was === undefined) continue;
    const now = e.value !== null && e.correct;
    if (was === now) continue;
    right.set(e.cell, now);
    broken += now ? -1 : 1;
    if (now) mends.push(k);
    if (broken === 0) return { mend: k + 1, mends };
  }
  return { mend: null, mends: [] };
}

/** Each square's first keystroke in [from, to) that `hits`, in log order. */
function firstHits(
  cells: readonly number[],
  log: PlayLog,
  from: number,
  to: number,
  hits: (k: number) => boolean,
): { steps: number[]; stepCells: number[] } {
  const want = new Set(cells);
  const found: { k: number; cell: number }[] = [];
  for (let k = Math.max(0, from); k < Math.min(to, log.count); k++) {
    const e = log.events[k]!;
    if (!want.has(e.cell) || !hits(k)) continue;
    want.delete(e.cell);
    found.push({ k, cell: e.cell });
  }
  return { steps: found.map((f) => f.k), stepCells: found.map((f) => f.cell) };
}

/** Where `pick` opens and what it follows. */
export function liveOf(pick: WirePick, log: PlayLog): Live {
  const at = pick.atSeconds;
  const close = log.landedBy(at);
  // A beat is told at its own moment, whatever its kind (ENDGAME.md section 5.8).
  if (isBeat(pick)) return instant(close, at);
  const start = log.landedBefore(pick.playFromSeconds);
  const ev = log.events;
  switch (pick.kind) {
    case "run": {
      const { steps, stepCells } = firstHits(
        pick.cells,
        log,
        start,
        close,
        (k) => ev[k]!.first,
      );
      if (steps.length === 0) return instant(close, at);
      return {
        ...instant(steps[0]! + 1, at),
        steps,
        stepCells,
        fromSeconds: ev[steps[0]!]!.atSeconds,
      };
    }
    case "written-over": {
      const { steps, stepCells } = firstHits(
        pick.cells,
        log,
        start,
        close,
        (k) => !ev[k]!.correct,
      );
      const { mend, mends } = mendOf(pick.cells, log, close);
      if (steps.length === 0) return { ...instant(close, at), mend, mends };
      return {
        open: steps[0]! + 1,
        steps,
        stepCells,
        fromSeconds: ev[steps[0]!]!.atSeconds,
        quiet: false,
        mend,
        mends,
      };
    }
    case "check":
      return { ...instant(close, at), ...mendOf(pick.cells, log, close) };
    case "silence": {
      const breaking = log.landedBefore(at);
      if (breaking <= 0) return instant(close, at);
      return {
        ...instant(breaking, at),
        quiet: true,
        fromSeconds: ev[breaking - 1]!.atSeconds,
      };
    }
    case "no-placement": {
      const breaking = log.landedBefore(at);
      let before = breaking - 1;
      while (before >= 0 && !ev[before]!.first) before--;
      if (before < 0) return instant(close, at);
      const steps: number[] = [];
      for (let k = before + 1; k < breaking; k++)
        if (ev[k]!.value !== null) steps.push(k);
      return {
        ...instant(before + 1, at),
        steps,
        fromSeconds: ev[before]!.atSeconds,
      };
    }
    case "wrong-letter": {
      const cell = pick.cells[0];
      if (cell === undefined) return instant(close, at);
      let fix = close - 1;
      while (fix >= 0 && ev[fix]!.cell !== cell) fix--;
      let typed = fix - 1;
      while (typed >= 0 && ev[typed]!.cell !== cell) typed--;
      const wrong = typed >= 0 ? ev[typed]! : null;
      if (wrong === null || wrong.value === null || wrong.correct)
        return instant(close, at);
      return { ...instant(typed + 1, at), fromSeconds: wrong.atSeconds };
    }
    default:
      return instant(close, at);
  }
}

type Value = Readonly<Record<string, unknown>>;

/** A count or a span, held between its floor and what was sent. */
function ticked(
  sent: unknown,
  type: "count" | "duration",
  value: number,
): Value | null {
  if (typeof sent !== "object" || sent === null) return null;
  const was = (sent as Value)[type];
  if (typeof was !== "number") return null;
  const floor = type === "count" ? 1 : 0;
  return { [type]: Math.min(was, Math.max(floor, value)) };
}

/** What a first sentence counts while its moment happens, by its key. */
const TICKS: Readonly<Record<string, readonly ("count" | "span")[]>> = {
  "run.placed": ["count", "span"],
  "writtenOver.squares": ["count"],
  "writtenOver.squaresOf": ["count"],
  "silence.gap": ["span"],
  "noPlacement.gap": ["span", "count"],
  "wrongLetter.stood": ["span"],
  // Version 3's first sentences of the same moments (ENDGAME.md section 6.3).
  "quiet.gap": ["span"],
  "quiet.typed": ["span", "count"],
  "wiped.squares": ["count"],
  "wiped.squaresOf": ["count"],
};

/**
 * The pick as it is told at `pos`: before `close`, its first sentence alone, its count and span
 * at where play stands; from `close`, what was sent, less any sentence about a mend still under
 * way. Exactly `pick` once all of it has happened.
 */
export function toldAt(
  pick: WirePick,
  live: Live,
  close: number,
  pos: number,
  log: PlayLog,
): WirePick {
  if (pos >= close - EPS) {
    if (live.mend === null || pos >= live.mend - EPS) return pick;
    const said = pick.sentences.filter((s) => !MENDS.has(s.key));
    return said.length === pick.sentences.length
      ? pick
      : { ...pick, sentences: said };
  }
  const first = pick.sentences[0];
  if (first === undefined) return pick;
  const landed = Math.floor(pos + EPS);
  const count = live.steps.filter((k) => k < landed).length;
  // A silence is counted ahead of its rest, so its figure lands and stands still.
  const span = live.quiet
    ? Math.max(0, log.toSeconds(close) - live.fromSeconds) *
      quietShare((pos - live.open) / Math.max(EPS, close - live.open))
    : Math.max(0, log.toSeconds(pos) - live.fromSeconds);
  const args: Record<string, unknown> = { ...first.args };
  for (const what of TICKS[first.key] ?? []) {
    const name = what === "count" ? "count" : "span";
    const next = ticked(
      args[name],
      what === "count" ? "count" : "duration",
      what === "count" ? count : span,
    );
    if (next !== null) args[name] = next;
  }
  const sentence: WireSentence = { key: first.key, args };
  return { ...pick, sentences: [sentence] };
}

/** The squares a moment lights at `pos`: those its steps have lit so far, while it happens and
 * when its steps are its squares; else all of them. */
export function litAt(
  cells: readonly number[],
  live: Live,
  close: number,
  pos: number,
): number[] {
  if (pos >= close - EPS || live.stepCells.length === 0) return [...cells];
  const landed = Math.floor(pos + EPS);
  const lit = new Set<number>();
  live.steps.forEach((k, i) => {
    if (k < landed) lit.add(live.stepCells[i]!);
  });
  return cells.filter((c) => lit.has(c));
}
