// The disc and the one line that winds into it (vectors/long-player/winding.json): an even length of it for
// each square, so that a mini has one turn of it and a Sunday many. Pure.
import type { Point } from "./letters";
import { NUMBERS } from "./numbers";

const { disc: D, label: LABEL, line: LINE, names: N, pin: PIN } = NUMBERS;
const TURN = Math.PI * 2;

export interface Winding {
  /** Its radius. */
  readonly disc: number;
  /** How far out the line starts. */
  readonly outer: number;
  /** From one turn to the next. */
  readonly pitch: number;
  /** How many squares long it is, and with it the room the pin has. */
  readonly n: number;
  /** The label's radius. */
  readonly label: number;
  /** The brass pin's middle, from the disc's. Null where nothing is in the order. */
  readonly pin: Point | null;
  /** Where the end of a piece is, in radians from the top. */
  end(piece: number): number;
  /** How far out the line is after such a turn. */
  out(turn: number): number;
}

export function windingOf({
  half,
  rings,
  placed,
  unknown,
}: {
  readonly half: number;
  readonly rings: number;
  readonly placed: number;
  readonly unknown: number;
}): Winding {
  const disc = half - N.edge - (rings - 1) * N.lines - D.under;
  const least = Math.min(LABEL.r, LABEL.share * disc);
  const outer = disc - LINE.edge;
  const inner = least + LINE.inner;
  const n = placed + (placed > 0 && unknown > 0 ? 1 : 0) + unknown;
  const pitch = Math.min(
    LINE.most,
    Math.sqrt(
      (Math.PI * (outer ** 2 - inner ** 2)) / (LINE.long * Math.max(1, n)),
    ),
  );
  const out = (turn: number): number => outer - (pitch * turn) / TURN;
  const end = (piece: number): number => {
    const long = piece * LINE.long * pitch;
    const inward = outer ** 2 - (pitch * long) / Math.PI;
    return ((outer - Math.sqrt(Math.max(0, inward))) * TURN) / pitch;
  };
  const label = Math.max(
    least,
    Math.min(LABEL.single * disc, out(end(n)) - pitch / 2 - LABEL.apart),
  );
  const at = (turn: number): Point => [
    Math.sin(turn) * out(turn),
    -Math.cos(turn) * out(turn),
  ];
  const last = end(placed);
  return {
    ...{ disc, outer, pitch, n, label, end, out },
    pin: placed === 0 ? null : at(last + (PIN.r + PIN.apart) / out(last)),
  };
}
