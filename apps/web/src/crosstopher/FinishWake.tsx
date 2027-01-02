// The board's wakes. The finish wake: once per game, on a finish seen live, the black square beside
// the last square filled lifts out of its cell, opens its eyes, looks at that square, holds about
// seven seconds, and closes; then the board is the board again. The milestone glance is the same
// drawing, about a second, looking at the word just finished. wakeChooser.ts and milestone.ts decide
// whether and where, wakeBeats.ts when each beat lands; this draws them.
//
// He is drawn over the board, never in it: a fixed layer laid on the block's cell, tracking the
// board's frame every frame, so nothing the board or the endgame's handover does is touched, and
// nothing here can move the board. From a cell of 56 px he is the rendered tile; below that, a flat
// face with drawn eyes.
import type { CSSProperties } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "../ui/useTheme";
import Crosstopher from "./Crosstopher";
import { plateSet } from "./plates";
import { decoded, plateUrls } from "./stage";
import { LIFT_AT_MS, WAKE_BEATS, wakeExpression } from "./wakeBeats";
import type { WakeKind, WakePhase } from "./wakeBeats";

/** From this cell size, in CSS px, he is the rendered tile; below it, a flat face. */
export const GLAZE_AT = 56;

type Phase = WakePhase;

const LIFT_MS = 240;

/** What a wake needs to be drawn: the block he is, and where he looks. */
export interface DrawnWake {
  readonly block: number;
  readonly gaze: readonly [number, number];
}

/** Reads the frame of the board on the page, or null while there is none. It keeps to one board until that is gone
 * or hidden, so that following a board every frame does not search the page every frame. */
function boardFrame(): () => DOMRect | null {
  let board: Element | null = null;
  const frameOf = (el: Element): DOMRect | null => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  };
  return () => {
    const kept = board && frameOf(board);
    if (kept) return kept;
    for (const el of document.querySelectorAll(".board-fit")) {
      const r = frameOf(el);
      if (r === null) continue;
      board = el;
      return r;
    }
    return null;
  };
}

function cellRect(
  board: DOMRect,
  cols: number,
  rows: number,
  cell: number,
): { left: number; top: number; width: number; height: number } {
  const w = board.width / cols;
  const h = board.height / rows;
  return {
    left: board.left + (cell % cols) * w,
    top: board.top + Math.floor(cell / cols) * h,
    width: w,
    height: h,
  };
}

export default function FinishWake({
  wake,
  kind = "finish",
  cols,
  rows,
  onDone,
}: {
  wake: DrawnWake;
  kind?: WakeKind;
  cols: number;
  rows: number;
  onDone: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  // Tile or flat is chosen once, at the cell size the finish happened at.
  const [glazed] = useState(() => {
    const b = boardFrame()();
    return b !== null && b.width / cols >= GLAZE_AT;
  });
  const [ink] = useState(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue("--cell-block")
      .trim(),
  );
  const [phase, setPhase] = useState<Phase>("enter");
  const [lifted, setLifted] = useState(false);
  // The tile is decoded before anything shows: his cell never lifts with no one in it.
  const [ready, setReady] = useState(!glazed);
  const theme = useTheme().theme;
  useEffect(() => {
    if (ready) return;
    let live = true;
    const body = plateUrls(plateSet("tile") ?? null, theme, "on").body;
    if (body)
      void decoded(body).then(() => {
        if (live) setReady(true);
      });
    return () => {
      live = false;
    };
  }, [ready, theme]);

  // Follow the board's frame every frame: a phone's stage can scroll, a window can resize, and the
  // solve's grid hands over to the endgame's in the same rect.
  useLayoutEffect(() => {
    let raf = 0;
    const frame = boardFrame();
    const place = (): void => {
      const el = layer.current;
      const b = frame();
      if (el && b) {
        const r = cellRect(b, cols, rows, wake.block);
        el.style.transform = `translate(${r.left}px, ${r.top}px)`;
        el.style.width = `${r.width}px`;
        el.style.height = `${r.height}px`;
        el.style.visibility = "visible";
      } else if (el) el.style.visibility = "hidden";
      raf = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(raf);
  }, [cols, rows, wake.block]);

  useEffect(() => {
    if (!ready) return;
    const timers = [
      window.setTimeout(() => setLifted(true), LIFT_AT_MS),
      ...WAKE_BEATS[kind].beats.map(([p, at]) =>
        window.setTimeout(() => setPhase(p), at),
      ),
      window.setTimeout(onDone, WAKE_BEATS[kind].doneMs),
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
    // onDone is read once: the wake is one run.
  }, [ready]);

  if (!ready) return null;

  const up = lifted && phase !== "leave";
  const ease = `${LIFT_MS}ms cubic-bezier(0.16, 1, 0.3, 1)`;
  const him: CSSProperties = {
    position: "absolute",
    inset: 0,
    transform: up ? "rotate(-4deg)" : "none",
    transition: `transform ${ease}, opacity ${ease}`,
    opacity: up ? 1 : 0,
    ...(glazed && {
      filter: "drop-shadow(0 2px 3px rgb(20 16 8 / 0.28))",
    }),
  };

  return createPortal(
    <div
      ref={layer}
      data-testid={kind === "finish" ? "finish-wake" : "milestone-wake"}
      data-block={wake.block}
      data-view={glazed ? "tile" : "flat"}
      data-phase={phase}
      aria-hidden
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        visibility: "hidden",
        pointerEvents: "none",
        zIndex: 20,
      }}
    >
      {/* His cell, as he lifts out of it: the board's hairline colour, as an empty cell's frame. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "var(--stroke)",
          opacity: up ? 1 : 0,
          transition: `opacity ${ease}`,
        }}
      />
      <div style={him}>
        {glazed ? (
          <Crosstopher
            set="tile"
            expression={wakeExpression(phase)}
            gaze={phase === "look" ? wake.gaze : null}
            style={{
              position: "absolute",
              left: "-5%",
              top: "-5%",
              width: "110%",
              height: "110%",
            }}
          />
        ) : (
          <>
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "var(--cell-block)",
                borderRadius: "14%",
              }}
            />
            <Crosstopher
              set="flat"
              ink={ink}
              expression={wakeExpression(phase)}
              gaze={phase === "look" ? wake.gaze : null}
              style={{ position: "absolute", inset: 0 }}
            />
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
