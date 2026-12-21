// The rebus entry, standing beside its square (design/solve/REBUS.md R6 to R9, R25 to R28). A
// paper card ringed in the board's focus gold, the same ring its square wears, so the eye ties the
// two. It never covers the word being solved (lensPlacement.ts), and nothing else on the screen moves
// for it: the board, the clue and the keys stay where they are, and the board stays live.
//
// It types nothing itself: keys reach the room through the board, as every other key does, and the
// entry here only shows them. A press on it keeps the value it opened with, to add to it (R18).
// Its motion (.rebus-lens) is styles.css's: it rises from its square, and under reduced motion
// fades in place.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import type { Direction } from "@crossy/engine";
import { Copy } from "@crossy/copy/web";
import type { RebusEntry } from "../input/rebus";
import { REBUS_CAP } from "../input/rebus";
import { lensPlacement } from "./lensPlacement";

/** The entry's type, against the board's square: big enough to read at a glance, never shouting. */
const TYPE = { ofSquare: 0.62, min: 20, max: 30 } as const;

export function RebusLens({
  cols,
  rows,
  direction,
  entry,
  pencil,
  hint,
  full,
  onKeep,
  onDone,
}: {
  cols: number;
  rows: number;
  /** The cursor's direction: the entry stands off this word (R6). */
  direction: Direction;
  entry: RebusEntry;
  /** Pencil mode: the entry shows in graphite, as it will be written (R11). */
  pencil: boolean;
  /** The first-time line (R25). */
  hint: boolean;
  /** Bumped on each refused letter past the cap (R9): the entry shakes its head and says why. */
  full: number;
  onKeep: () => void;
  /** The trailing return mark's press, on a fine pointer: the same as Enter (R12). */
  onDone: () => void;
}) {
  const place = lensPlacement({ cols, rows, cell: entry.cell, direction });
  const ref = useRef<HTMLDivElement>(null);
  const [square, setSquare] = useState(0);

  // The board's square in pixels, for the entry's type size. Tracked, since a phone's board
  // resizes with the viewport.
  useLayoutEffect(() => {
    const board = ref.current?.closest(".board-wrap");
    if (!(board instanceof HTMLElement)) return;
    const measure = () => setSquare(board.clientWidth / cols);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    return () => observer.disconnect();
  }, [cols]);

  const size = Math.round(
    Math.min(TYPE.max, Math.max(TYPE.min, square * TYPE.ofSquare)),
  );
  const atCap = entry.letters.length >= REBUS_CAP;
  const speech =
    entry.letters === ""
      ? Copy.solve.rebus.speech.empty
      : Copy.solve.rebus.speech.value({ letters: entry.letters });

  const keep = (e: PointerEvent<HTMLDivElement>) => {
    // Keep the board's focus and the keys with it: the press only changes the entry.
    e.preventDefault();
    e.stopPropagation();
    onKeep();
  };

  const anchor: CSSProperties = {
    left: `${place.square.left}%`,
    top: `${place.square.top}%`,
    width: `${place.square.width}%`,
    height: `${place.square.height}%`,
  };

  return (
    <div className="rebus-anchor" style={anchor}>
      <div
        ref={ref}
        className="rebus-lens"
        data-side={place.side}
        data-align={place.align}
        data-pencil={pencil || undefined}
        role="group"
        aria-label={Copy.solve.rebus.start}
        onPointerDown={keep}
      >
        <div
          key={full}
          className="rebus-lens-row"
          data-nudge={full > 0 || undefined}
          style={{ fontSize: `${size}px` }}
        >
          {entry.letters === "" ? (
            <span className="rebus-lens-placeholder">
              {Copy.solve.rebus.placeholder}
            </span>
          ) : entry.selected ? (
            <span className="rebus-lens-letters" data-selected="">
              {entry.letters}
            </span>
          ) : (
            <span className="rebus-lens-letters">{entry.letters}</span>
          )}
          {!entry.selected && !atCap && (
            <span className="rebus-lens-caret" aria-hidden />
          )}
          <button
            type="button"
            className="rebus-lens-done"
            aria-label={Copy.solve.rebus.commit}
            tabIndex={-1}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDone();
            }}
          >
            <ReturnGlyph />
          </button>
        </div>
        {(hint || (atCap && full > 0)) && (
          <p className="rebus-lens-hint">
            {atCap && full > 0
              ? Copy.solve.rebus.full({ count: REBUS_CAP })
              : Copy.solve.rebus.hint}
          </p>
        )}
        <span className="sr-only" aria-live="polite">
          {speech}
        </span>
      </div>
    </div>
  );
}

/** The return key's mark, drawn inline, tinted to the current text. */
function ReturnGlyph() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M13 3v5.5a1.5 1.5 0 0 1-1.5 1.5H3.5M6 7 3 10l3 3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
