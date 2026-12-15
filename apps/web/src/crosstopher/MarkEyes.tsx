// The header mark's eyes, for the one second a friend's join wakes him (joinBlink.ts decides when,
// markBeat.ts how shut and how drawn at each moment). Drawn as the board's flat face draws them
// (the finish wake below a 56 px cell): the rig's eyes over the mark's own ink square, square on,
// looking at the gold beside him. Laid over the mark, never in it: the mark's geometry is untouched
// and nothing here can move the header. Loaded only when the first join lands.
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTheme } from "../ui/useTheme";
import { FLAT } from "./camera";
import { drawEyes, flatLook } from "./draw";
import { MARK_BEAT, markBeat } from "./markBeat";
import { aimedTarget, eyeShape } from "./rig";

/** His face in the mark (primitives.tsx AsleepMark, docs/design/logo/generate.py): the ink square
 * at (0.6, 5.4), 23.2 on a side, in a 32 box, turned -5 degrees about its own centre. */
const FACE = { x: 0.6, y: 5.4, size: 23.2, box: 32, turn: -5 } as const;

/** The pupils are the face showing through: the fill of the mark's face as it is painted now (its
 * `data-mark-face` rect for the theme on screen), read from the mark itself so the two never drift. */
function faceInk(cv: HTMLCanvasElement): string | null {
  const faces = cv.parentElement?.querySelectorAll("[data-mark-face]") ?? [];
  for (const f of faces) {
    const r = f.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return getComputedStyle(f).fill;
  }
  return null;
}

export default function MarkEyes({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useTheme().theme;
  const done = useRef(onDone);
  done.current = onDone;

  // Size the canvas to its box at the device's pixel ratio before the first frame paints.
  useLayoutEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
  }, []);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d") ?? null;
    const ink = cv ? faceInk(cv) : null;
    // No face painted (the mark is hidden at this width): nothing to draw on.
    if (!ctx || !cv || ink === null) {
      done.current();
      return;
    }
    const look = flatLook(ink);
    const L = aimedTarget("watching", "L", null);
    const R = aimedTarget("watching", "R", null);
    const start = performance.now();
    let raf = 0;
    const frame = (now: number): void => {
      const t = Math.max(0, now - start);
      const { lids, alpha } = markBeat(t);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      drawEyes(
        ctx,
        FLAT,
        { L: eyeShape(L, "L", lids), R: eyeShape(R, "R", lids) },
        look,
        [0, 0, cv.width, cv.height],
        alpha,
      );
      if (t >= MARK_BEAT.doneMs) done.current();
      else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [theme]);

  const pct = (v: number): string => `${(v / FACE.box) * 100}%`;
  return (
    <canvas
      ref={canvas}
      data-testid="mark-eyes"
      aria-hidden
      style={{
        position: "absolute",
        left: pct(FACE.x),
        top: pct(FACE.y),
        width: pct(FACE.size),
        height: pct(FACE.size),
        transform: `rotate(${FACE.turn}deg)`,
        pointerEvents: "none",
      }}
    />
  );
}
