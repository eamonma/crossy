// Prototype only (`?demo=reveal`). Spotlight's title in the band, able to arrive big first (round
// two, arrive.ts). The title is one element laid out in the band, as 1b lays it out; the big pose
// is that same element moved and scaled by a transform, so the settle is the transform easing
// back to none. Nothing animates layout: the band's box is measured once per title, and only
// transform and opacity change over time.
//
// Under Reduce Motion the title is drawn twice, still: big over the board and in the band, and
// the two crossfade.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Arrival, Pose } from "./arrive";
import type { Box } from "./moment";
import type { Form } from "./scenes";

/** The band title's size and the big title's, in a screen's units (Spotlight's band and 1a's
 * envelope set the floor: the big title is at least the envelope's). */
const BAND_FONT: Record<Form, number> = { tv: 4.4, laptop: 4.4, phone: 4.8 };
const BIG_FONT: Record<Form, number> = { tv: 9.6, laptop: 9.6, phone: 7.4 };
/** The widest the big title may be. */
const BIG_MAX_W: Record<Form, number> = { tv: 106, laptop: 106, phone: 37 };

interface Measure {
  /** The title's box in the band, from the band's top left, in the screen's units. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** The widest line of the text itself. */
  readonly text: number;
}

const same = (a: Measure | null, b: Measure): boolean =>
  a !== null &&
  Math.abs(a.x - b.x) < 0.01 &&
  Math.abs(a.y - b.y) < 0.01 &&
  Math.abs(a.w - b.w) < 0.01 &&
  Math.abs(a.h - b.h) < 0.01 &&
  Math.abs(a.text - b.text) < 0.01;

export function ArrivingTitle({
  kind,
  text,
  opacity,
  pose,
  form,
  band,
  board,
  height,
}: {
  kind: Arrival;
  text: string;
  /** The line's own arrival and fade (linesOf). */
  opacity: number;
  pose: Pose;
  form: Form;
  /** The band's box, and the board's, in the screen's units. */
  band: Box;
  board: { cx: number; cy: number };
  /** The screen's height in its units: the fall and the flinch are shares of it. */
  height: number;
}) {
  const outer = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [m, setM] = useState<Measure | null>(null);

  // Offsets ignore transforms, so this reads the band's own layout whatever the pose.
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    const parent = o?.parentElement;
    if (!o || !i || !parent) return;
    const unit = parent.offsetWidth / band.w;
    if (unit <= 0) return;
    const next: Measure = {
      x: o.offsetLeft / unit,
      y: o.offsetTop / unit,
      w: o.offsetWidth / unit,
      h: o.offsetHeight / unit,
      text: i.offsetWidth / unit,
    };
    setM((prev) => (same(prev, next) ? prev : next));
  });

  const moving = kind !== "none" && m !== null;
  const big =
    m === null
      ? 1
      : Math.min(BIG_FONT[form] / BAND_FONT[form], BIG_MAX_W[form] / m.text);
  // The big pose's place: over the board's centre; the slam lands on the band's own line.
  const dx =
    m === null || kind === "slam" ? 0 : board.cx - (band.x + m.x + m.w / 2);
  const dy =
    m === null || kind === "slam" ? 0 : board.cy - (band.y + m.y + m.h / 2);
  const origin = kind === "slam" ? "50% 100%" : "50% 50%";
  const transformAt = (b: number, p: Pose): string | undefined => {
    if (b <= 0 && p.drop === 0 && p.sx === 1 && p.sy === 1) return undefined;
    const k = 1 + (big - 1) * b;
    return `translate(calc(var(--u) * ${dx * b}), calc(var(--u) * ${dy * b + p.drop * height})) scale(${k * p.sx}, ${k * p.sy})`;
  };

  const stamp = kind === "stamp";
  const layers = (
    <>
      {stamp && (
        <span
          className="rv-stamp-deboss"
          aria-hidden
          style={{ opacity: pose.deboss }}
        >
          {text}
        </span>
      )}
      <span ref={inner} className="rv-arrive-text">
        {text}
      </span>
      {stamp && (
        <span
          className="rv-stamp-ink"
          aria-hidden
          style={{ opacity: pose.ink }}
        >
          {text}
        </span>
      )}
    </>
  );

  // Reduce Motion: the band's title fades up as the big one, still, fades away.
  if (pose.cross > 0 && pose.cross < 1 && moving)
    return (
      <>
        <span
          ref={outer}
          className="rv-spot-title rv-arrive"
          style={{ opacity: opacity * pose.cross }}
        >
          {layers}
        </span>
        <span
          className="rv-spot-title rv-arrive rv-arrive-clone"
          aria-hidden
          style={
            {
              left: `calc(var(--u) * ${m.x - 1})`,
              top: `calc(var(--u) * ${m.y})`,
              width: `calc(var(--u) * ${m.w + 2})`,
              opacity: opacity * (1 - pose.cross),
              transform: transformAt(1, pose),
              transformOrigin: origin,
            } as CSSProperties
          }
        >
          {text}
        </span>
      </>
    );

  return (
    <span
      ref={outer}
      className="rv-spot-title rv-arrive"
      data-big={(moving && pose.big > 0) || undefined}
      style={{
        opacity: opacity * (kind === "none" ? 1 : pose.opacity),
        transform: moving ? transformAt(pose.big, pose) : undefined,
        transformOrigin: origin,
      }}
    >
      {layers}
    </span>
  );
}
