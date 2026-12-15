// What a touch on the log means (design/post-game/ENDGAME-SURFACE.md section 2.4), and the log as
// a screen reader reaches it (section 3). Pure: numbers and drawn frames in, meanings out. The
// web's EndgameTouch (iOS).
//
// The log is a native scroller, so a drag scrolls wherever it starts and the browser sends no
// click for it. What is left to say here: only a clear tap acts, and a tap anywhere on a word row
// opens the word nearest it.
import { Copy } from "@crossy/copy/web";
import { joinSeries } from "../ui/listJoin";
import type { LogRow } from "./logRows";
import { clockDigits } from "./sentences";

/** A touch becomes a drag once it has travelled this far, in CSS pixels. */
export const DRAG_START_PX = 6;
/** A clear tap travels less than this, in CSS pixels: the board's own tap slop. */
export const TAP_PX = 10;
/** A clear tap lifts before this many milliseconds: the board's own tap time. */
export const TAP_MS = 250;

export const isDrag = (travel: number): boolean => travel >= DRAG_START_PX;

/** One press on the log, from down to up. */
export interface Press {
  /** The pointer's type, as a pointer event gives it. */
  readonly pointer: string;
  /** From where it went down to where it came up. */
  readonly travel: number;
  /** The farthest it got from where it went down. */
  readonly farthest: number;
  readonly ms: number;
}

/**
 * Whether a press is a clear tap: never a drag, and lifted short of the tap slop and, for a
 * finger or a pen, the tap time. A mouse never scrolls the log by dragging, so a held click is
 * still a click.
 */
export function isClearTap(press: Press): boolean {
  if (isDrag(press.farthest) || press.travel >= TAP_PX) return false;
  return press.pointer === "mouse" || press.ms < TAP_MS;
}

/** A word as drawn: its tag and its chips. */
export interface Frame {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** How far `v` lies outside `lo..hi`, or 0 inside it. */
const outside = (v: number, lo: number, hi: number): number =>
  v < lo ? lo - v : v > hi ? v - hi : 0;

/**
 * The word a tap in a word row means: the tapped line decides first, then the word on it nearest
 * the tap. The row's time, its gaps and its trailing space all count, so a tap anywhere on a word
 * row opens a word. Null when the row draws no word.
 */
export function wordAt(
  p: { readonly x: number; readonly y: number },
  frames: readonly Frame[],
): number | null {
  let nearest = -1;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    const best = frames[nearest];
    if (
      best === undefined ||
      outside(p.y, f.top, f.bottom) < outside(p.y, best.top, best.bottom)
    )
      nearest = i;
  }
  const lineOf = frames[nearest];
  if (lineOf === undefined) return null;
  const line = (lineOf.top + lineOf.bottom) / 2;
  let word = nearest;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]!;
    const best = frames[word]!;
    if (
      f.top <= line &&
      line <= f.bottom &&
      outside(p.x, f.left, f.right) < outside(p.x, best.left, best.right)
    )
      word = i;
  }
  return word;
}

/**
 * One row of the log as a screen reader reaches it: every row one element, in the log's order. A
 * word row is a button that names its words and opens the first; each further word is a control
 * of its own. A sentence row and the end row read their time and sentence, and go there.
 */
export type SpokenRow =
  | {
      readonly kind: "word";
      readonly row: number;
      readonly label: string;
      /** The row's words after the first, each with its place in the row. */
      readonly more: readonly {
        readonly word: number;
        readonly label: string;
      }[];
    }
  | { readonly kind: "moment"; readonly row: number; readonly label: string };

export function spokenRows(rows: readonly LogRow[]): SpokenRow[] {
  return rows.map((row, i): SpokenRow => {
    if (row.kind === "word") {
      // A word names nobody: its clue's name and what pressing it does.
      const names = row.words.map((w) => Copy.solve.clueName(w.clue));
      return {
        kind: "word",
        row: i,
        label: Copy.endgame.log.openWord({ label: joinSeries(names) }),
        more: names.slice(1).map((name, n) => ({
          word: n + 1,
          label: Copy.endgame.log.openNamed({ label: name }),
        })),
      };
    }
    // A pick this build cannot say is its time alone: nothing stands in for the sentence.
    const sentence =
      row.kind === "pick" ? row.pick.text : Copy.endgame.log.finished;
    const time = clockDigits(row.t);
    return {
      kind: "moment",
      row: i,
      label: sentence === "" ? time : `${time} ${sentence}`,
    };
  });
}
