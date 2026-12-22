// The board's duck (design/solve/FLARE.md F9): for a breath the board steps back, then recovers,
// while a few squares stay forward. It is a state of the board, not of any one feature: a request
// names the squares that stay forward and, if it wants, how long to hold; one duck runs at a time,
// and a newer request replaces the one running. The flare is its only caller; a clue that names
// another clue makes the board step back by a rule of its own (salience.ts). The viewer's own word
// and square always stay forward.
//
// What dims is the board's treatments (square grounds, highlights, other cursors, stickers), never
// a letter: CrosswordGrid draws the veil under the letters. Pure, over an explicit clock; the
// timing is the view's to keep (useBoardDuck).

/** Down, held, back (F9). */
export const DUCK_DOWN_MS = 150;
export const DUCK_HOLD_MS = 600;
export const DUCK_UP_MS = 250;

export interface DuckRequest {
  /** The squares that stay forward. */
  readonly keep: ReadonlySet<number>;
  /** How long the board stays down, after the way down; DUCK_HOLD_MS when absent. */
  readonly holdMs?: number;
}

export interface Duck {
  /** A new id for every request, so a replacement is told apart from the one it replaced. */
  readonly id: number;
  readonly keep: ReadonlySet<number>;
  readonly at: number;
  readonly holdMs: number;
}

export type DuckPhase = "down" | "held" | "up";

/** Start a duck, replacing whatever ran before it. */
export function startDuck(
  previous: Duck | null,
  request: DuckRequest,
  now: number,
): Duck {
  return {
    id: (previous?.id ?? 0) + 1,
    keep: request.keep,
    at: now,
    holdMs: request.holdMs ?? DUCK_HOLD_MS,
  };
}

/** Where the duck stands at `now`, or null once the board has recovered. */
export function duckPhase(duck: Duck, now: number): DuckPhase | null {
  const t = now - duck.at;
  if (t < 0) return null;
  if (t < DUCK_DOWN_MS) return "down";
  if (t < DUCK_DOWN_MS + duck.holdMs) return "held";
  if (t < DUCK_DOWN_MS + duck.holdMs + DUCK_UP_MS) return "up";
  return null;
}

/** The next moment the phase changes, or null when the duck is over. */
export function duckDeadline(duck: Duck, now: number): number | null {
  const marks = [
    duck.at + DUCK_DOWN_MS,
    duck.at + DUCK_DOWN_MS + duck.holdMs,
    duck.at + DUCK_DOWN_MS + duck.holdMs + DUCK_UP_MS,
  ];
  return marks.find((m) => m > now) ?? null;
}

/**
 * The squares that stay forward: the request's, and the viewer's own current word and square,
 * which the duck never takes from them.
 */
export function duckForward(
  keep: ReadonlySet<number>,
  own: { readonly cells: readonly number[]; readonly cell: number } | null,
): ReadonlySet<number> {
  if (own === null) return keep;
  const forward = new Set(keep);
  for (const cell of own.cells) forward.add(cell);
  forward.add(own.cell);
  return forward;
}
