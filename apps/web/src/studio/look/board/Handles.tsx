// The outline of something on the grid, to be dragged by its middle or by a corner. It catches on whole squares. From
// the keyboard the arrows move the outline, and plus and minus change its size.
import { useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { ArtFrame } from "@crossy/protocol";
import type { Shape } from "../../../grid/units";

const CORNERS = ["nw", "ne", "se", "sw"] as const;
type Corner = (typeof CORNERS)[number];
/** So near a whole square it goes there. */
const CATCH = 0.16;
const STEP = 0.25;
/** PROTOCOL.md section 12: within 25 of the grid's corner, and no side over 75. */
const within = ({ x, y, w, h }: ArtFrame): ArtFrame => {
  const short = (v: number): number => Math.round(v * 1e4) / 1e4;
  return {
    x: short(Math.min(25, Math.max(-25, x))),
    y: short(Math.min(25, Math.max(-25, y))),
    w: short(Math.min(75, Math.max(1, w))),
    h: short(Math.min(75, Math.max(0.5, h))),
  };
};
const catchOn = (v: number, free: boolean): number =>
  !free && Math.abs(v - Math.round(v)) < CATCH ? Math.round(v) : v;

/** Larger or smaller by so many squares across, its shape kept, and one corner or its middle where it was. */
export function sized(
  was: ArtFrame,
  by: number,
  corner: Corner | null,
): ArtFrame {
  const w = Math.max(1, was.w + by);
  const h = (w / was.w) * was.h;
  const [west, north] = [
    corner === null ? 0.5 : corner.includes("w") ? 1 : 0,
    corner === null ? 0.5 : corner.includes("n") ? 1 : 0,
  ];
  return within({
    x: was.x + (was.w - w) * west,
    y: was.y + (was.h - h) * north,
    w,
    h,
  });
}

export function Handles({
  label,
  frame,
  grid,
  onFrame,
  onHold,
}: {
  label: string;
  frame: ArtFrame;
  grid: Shape;
  /** `gesture` is the same for every step of one drag, which is one thing to undo. */
  onFrame: (frame: ArtFrame, gesture: string) => void;
  onHold: (held: boolean) => void;
}) {
  const held = useRef<{
    readonly x: number;
    readonly y: number;
    readonly frame: ArtFrame;
    readonly corner: Corner | null;
    readonly unit: number;
    readonly gesture: string;
  } | null>(null);
  const [caught, setCaught] = useState<{
    readonly x: number | null;
    readonly y: number | null;
  }>({ x: null, y: null });
  const start = (corner: Corner | null) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const board = e.currentTarget.closest<HTMLElement>('[role="grid"]')!;
    held.current = {
      x: e.clientX,
      y: e.clientY,
      frame,
      corner,
      unit: board.getBoundingClientRect().width / grid.cols,
      gesture: `${e.timeStamp}`,
    };
    onHold(true);
  };
  const move = (e: PointerEvent<HTMLElement>): void => {
    const h = held.current;
    if (h === null) return;
    const [dx, dy] = [(e.clientX - h.x) / h.unit, (e.clientY - h.y) / h.unit];
    const was = h.frame;
    let next: ArtFrame;
    if (h.corner === null) {
      let x = catchOn(was.x + dx, e.altKey);
      let y = catchOn(was.y + dy, e.altKey);
      // The far edges catch as well as the near ones.
      if (x === was.x + dx) x = catchOn(x + was.w, e.altKey) - was.w;
      if (y === was.y + dy) y = catchOn(y + was.h, e.altKey) - was.h;
      next = within({ ...was, x, y });
    } else {
      const across = h.corner.includes("w") ? -dx : dx;
      const down = ((h.corner.includes("n") ? -dy : dy) * was.w) / was.h;
      const w = catchOn(was.w + Math.max(across, down), e.altKey);
      next = sized(was, w - was.w, h.corner);
    }
    const on = (a: number, b: number, edge: number): number | null =>
      Math.abs(a) < 0.001 ? 0 : Math.abs(b - edge) < 0.001 ? edge : null;
    setCaught({
      x: on(next.x, next.x + next.w, grid.cols),
      y: on(next.y, next.y + next.h, grid.rows),
    });
    onFrame(next, h.gesture);
  };
  const drop = (): void => {
    if (held.current === null) return;
    held.current = null;
    setCaught({ x: null, y: null });
    onHold(false);
  };
  const key = (e: KeyboardEvent): void => {
    const by = e.shiftKey ? 1 : STEP;
    const moved = {
      ArrowLeft: [-by, 0],
      ArrowRight: [by, 0],
      ArrowUp: [0, -by],
      ArrowDown: [0, by],
    }[e.key];
    const grown = { "+": by, "=": by, "-": -by, _: -by }[e.key];
    if (moved === undefined && grown === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    onFrame(
      moved === undefined
        ? sized(frame, grown!, null)
        : within({
            ...frame,
            x: frame.x + moved[0]!,
            y: frame.y + moved[1]!,
          }),
      "keys",
    );
  };
  const events = {
    onPointerMove: move,
    onPointerUp: drop,
    onPointerCancel: drop,
  };
  const share = (v: number, of: number): string => `${(v / of) * 100}%`;
  return (
    <div
      className="sl-handles"
      style={{
        left: share(frame.x, grid.cols),
        top: share(frame.y, grid.rows),
        width: share(frame.w, grid.cols),
        height: share(frame.h, grid.rows),
      }}
    >
      {caught.x !== null && (
        <i
          className="sl-caught"
          data-way="down"
          style={{ left: share(caught.x - frame.x, frame.w) }}
        />
      )}
      {caught.y !== null && (
        <i
          className="sl-caught"
          data-way="across"
          style={{ top: share(caught.y - frame.y, frame.h) }}
        />
      )}
      <button
        type="button"
        className="sl-outline"
        aria-label={label}
        onPointerDown={start(null)}
        onKeyDown={key}
        {...events}
      />
      {CORNERS.map((corner) => (
        <span
          key={corner}
          className="sl-corner"
          data-corner={corner}
          onPointerDown={start(corner)}
          {...events}
        />
      ))}
    </div>
  );
}
