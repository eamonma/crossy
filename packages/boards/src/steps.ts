// How long things take when a maker has not said. Worked out once, before a strip is sent, and written into it:
// no player has this rule, so a change of it never changes a puzzle that is out.
import type {
  Board,
  Part,
  SquaresChange,
  Strip,
  Thing,
  ThingChange,
} from "@crossy/protocol/boards";
import { LIMITS } from "./limits";
import { boardAt, heldAt, isThere } from "./strip";
import type { ThingOn } from "./strip";

export type What = "comes" | "goes" | "changes" | "moves";
/** One thing that happens on the way to a board, in ms from when the board before is left. */
export interface Step {
  /** A thing's id, or `dark`, `gone` or `lit`. */
  readonly of: string;
  readonly what: What;
  readonly from: number;
  readonly to: number;
}
interface Takes {
  readonly of: string;
  readonly thing?: Thing<unknown>;
  readonly what: What;
  readonly ms: number;
}

const TAKES = {
  dark: 900,
  gone: 500,
  lit: 240,
  litLeast: 900,
  litMost: 4_200,
  unlit: 500,
  comes: 1_800,
  goes: 1_000,
  moves: 1_000,
  colors: 1_400,
  frame: 1_000,
  strength: 800,
} as const;

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
const alike = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
const sameFrame = (a: ThingOn["frame"], b: ThingOn["frame"]): boolean =>
  near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h);

/** What happens to a thing: it comes, goes or changes, and its drawing may move. */
function takesOf(
  strip: Strip<unknown>,
  thing: Thing<unknown>,
  k: number,
): readonly Takes[] {
  const [was, is] = [heldAt(strip, thing, k - 1), heldAt(strip, thing, k)];
  const of = thing.id;
  const takes = (what: What, ms: number): Takes[] =>
    ms > 0 ? [{ of, thing, what, ms }] : [];
  const before = isThere(was) ? was.shown : 0;
  if (!isThere(is)) return takes("goes", TAKES.goes * before);
  const moves = takes(
    "moves",
    thing.drawing === undefined
      ? 0
      : (thing.ms ?? TAKES.moves) *
          Math.abs(is.state - (before > 0 ? was.state : 0)),
  );
  const more = is.shown - before;
  if (!near(more, 0))
    return [
      ...takes(
        more > 0 ? "comes" : "goes",
        (more > 0 ? TAKES.comes : TAKES.goes) * Math.abs(more),
      ),
      ...moves,
    ];
  const longest = Math.max(
    alike(was.colors, is.colors) ? 0 : TAKES.colors,
    sameFrame(was.frame!, is.frame) ? 0 : TAKES.frame,
    near(was.strength, is.strength) ? 0 : TAKES.strength,
  );
  return [...takes("changes", longest), ...moves];
}

/** A list of squares: whether some come, some go or both. */
function takesOfSquares(
  of: "gone" | "lit",
  was: readonly number[],
  is: readonly number[],
  ms: (come: number, go: number) => number,
): readonly Takes[] {
  const come = is.filter((cell) => !was.includes(cell)).length;
  const go = was.filter((cell) => !is.includes(cell)).length;
  return come + go === 0
    ? []
    : [
        {
          of,
          what: come === 0 ? "goes" : go === 0 ? "comes" : "changes",
          ms: ms(come, go),
        },
      ];
}

/** What changes on the way to board `k`, in the order it happens, and how long all of it takes. */
export function stepsTo(
  strip: Strip<unknown>,
  k: number,
): { readonly ms: number; readonly steps: readonly Step[] } {
  if (k === 0) return { ms: 0, steps: [] };
  const [a, b] = [boardAt(strip, k - 1), boardAt(strip, k)];
  const board = strip.boards[k]!;
  const letters = [
    ...takesOfSquares("gone", a.gone, b.gone, (come, go) =>
      come > 0 && go > 0 ? 2 * TAKES.gone : TAKES.gone,
    ),
    ...takesOfSquares(
      "lit",
      a.lit,
      b.lit,
      (come, go) =>
        (go > 0 ? TAKES.unlit : 0) +
        (come === 0
          ? 0
          : Math.min(
              TAKES.litMost,
              Math.max(TAKES.litLeast, TAKES.lit * come),
            )),
    ),
  ];
  const dark: Takes[] = near(a.dark, b.dark)
    ? []
    : [
        {
          of: "dark",
          what: b.dark > a.dark ? "comes" : "goes",
          ms: TAKES.dark * Math.abs(b.dark - a.dark),
        },
      ];
  const things = strip.things.map((thing) => takesOf(strip, thing, k));
  const arrives = (one: readonly Takes[]): boolean => one[0]?.what === "comes";
  const of = (key: string, returns: boolean): readonly Takes[] =>
    letters.filter(
      (one) => one.of === key && (one.what === "goes") === returns,
    );

  const steps: Step[] = [];
  let at = 0;
  /** All at once, and the next waits for the longest. */
  const together = (all: readonly Takes[]): void => {
    for (const { of, what, ms } of all)
      steps.push({ of, what, from: at, to: at + ms });
    at += Math.max(0, ...all.map(({ ms }) => ms));
  };
  together([...dark, ...of("gone", false), ...of("lit", true)]);
  together(things.filter((one) => !arrives(one)).flat());
  for (const one of things.filter(arrives))
    for (const each of one) together([each]);
  together(of("gone", true));
  together(of("lit", false));

  const ms = board.ms ?? Math.min(LIMITS.ms, at);
  const share = at === 0 ? 0 : ms / at;
  const said = ({ of, what }: Step): Part | undefined =>
    of === "dark" || of === "gone" || of === "lit"
      ? board[of]?.when
      : what === "moves"
        ? board.things?.[of]?.moves
        : board.things?.[of]?.when;
  return {
    ms,
    steps: steps
      .map((step) => {
        const part = said(step);
        const [from, to] = part
          ? [part[0] * ms, part[1] * ms]
          : [step.from * share, step.to * share];
        return { ...step, from, to };
      })
      .sort((x, y) => x.from - y.from),
  };
}

/** In ten-thousandths: under 2 ms of the longest ending. */
const short = (part: number): number => Math.round(part * 1e4) / 1e4;

/** The same strip with every time written out, so that a player works out none. */
export function timed<Picture>(strip: Strip<Picture>): Strip<Picture> {
  return {
    things: strip.things,
    boards: strip.boards.map((board, k): Board => {
      if (k === 0) return board;
      const { ms: exact, steps } = stepsTo(strip, k);
      const ms = Math.round(exact);
      const whenOf = (of: string, moves = false): Part | undefined => {
        const step = steps.find(
          (one) => one.of === of && (one.what === "moves") === moves,
        );
        return step && exact > 0
          ? [short(step.from / exact), short(step.to / exact)]
          : undefined;
      };
      const change = <T extends ThingChange | SquaresChange | { to: number }>(
        said: T,
        when: Part | undefined,
      ): T => ({ ...said, ...(when && { when }) });
      return {
        ...board,
        ms,
        hold: Math.round(board.hold ?? 0),
        ...(board.things && {
          things: Object.fromEntries(
            Object.entries(board.things).map(([id, said]) => {
              const moves = whenOf(id, true);
              return [
                id,
                { ...change(said, whenOf(id)), ...(moves && { moves }) },
              ];
            }),
          ),
        }),
        ...(board.dark && { dark: change(board.dark, whenOf("dark")) }),
        ...(board.gone && { gone: change(board.gone, whenOf("gone")) }),
        ...(board.lit && { lit: change(board.lit, whenOf("lit")) }),
      };
    }),
  };
}
