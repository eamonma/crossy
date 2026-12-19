// PROTOTYPE (tv-layouts): throwaway. Margin: each clue stands in the margin beside its own word, at
// the word's row, on the side of the board the word leans to, with a hairline in the solver's colour
// running to the board's edge. The board keeps its full size and the strip stays. Notes that would
// collide stack and their lines bend to reach the row. The join QR is the lobby's corner, smaller,
// and the notes keep clear of it.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Baseline, CornerJoin } from "./Baseline";
import {
  Board,
  Clock,
  Head,
  Prose,
  Strip,
  boxAt,
  names,
  useRoom,
  useTvUnit,
} from "./shared";
import type { LayoutProps, LitClue, Room } from "./shared";

type Side = "left" | "right";

export function Margin({ room, clues, qr }: LayoutProps) {
  const r = useRoom(room);
  if (!clues) return <Baseline r={r} corner={qr} />;
  const box = boxAt(r, 50);
  const { cols } = r.puzzle;
  const sideOf = (l: LitClue): Side => {
    const first = l.clue.cells[0] ?? 0;
    const c0 = first % cols;
    const centre =
      l.clue.direction === "across" ? c0 + l.clue.cells.length / 2 : c0 + 0.5;
    return centre <= cols / 2 ? "left" : "right";
  };
  const left = r.lit.filter((l) => sideOf(l) === "left");
  const right = r.lit.filter((l) => sideOf(l) === "right");
  const height = { height: `calc(var(--u) * ${box.h})` };
  return (
    <div className="tv-stage">
      <div className="tv-side tv-left tvp-margin-col" style={height}>
        <Head title={r.title} />
        <span />
        <Notes r={r} side="left" notes={left} top={6.5} bottom={0} />
      </div>
      <Board r={r} box={box} />
      <div className="tv-side tv-right tvp-margin-col" style={height}>
        <Clock r={r} />
        {qr ? <CornerJoin /> : <span />}
        <Notes
          r={r}
          side="right"
          notes={right}
          top={10.5}
          bottom={qr ? 17 : 0}
        />
      </div>
      <Strip r={r} />
    </div>
  );
}

/** One margin's notes, placed at their rows and kept from colliding. `top` and `bottom` are the
 * units the column's own head and foot hold. */
function Notes({
  r,
  side,
  notes,
  top,
  bottom,
}: {
  r: Room;
  side: Side;
  notes: readonly LitClue[];
  top: number;
  bottom: number;
}) {
  const u = useTvUnit();
  const host = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<
    ReadonlyMap<string, { y: number; row: number }>
  >(new Map());
  const rows = r.puzzle.rows;
  const { cols } = r.puzzle;
  const sig = notes.map((n) => `${n.key}:${n.people.length}`).join(",");
  // The notes as of this render, read by the layout pass without making it rerun every render.
  const latest = useRef(notes);
  latest.current = notes;

  useLayoutEffect(() => {
    const el = host.current;
    if (el === null) return;
    const H = el.clientHeight;
    const cell = H / rows;
    const gap = u * 1.4;
    // The meta line's middle sits on the word's row.
    const lead = u * 1.1;
    const items = latest.current
      .map((n) => {
        const first = n.clue.cells[0] ?? 0;
        const row = Math.floor(first / cols);
        const node = el.querySelector<HTMLElement>(`[data-note="${n.key}"]`);
        return {
          key: n.key,
          row: (row + 0.5) * cell,
          h: node?.offsetHeight ?? u * 6,
        };
      })
      .sort((a, b) => a.row - b.row);
    const min = u * top;
    const max = H - u * bottom;
    let at = min;
    const ys = items.map((it) => {
      const y = Math.max(it.row - lead, at);
      at = y + it.h + gap;
      return y;
    });
    // Pushed past the foot: settle upward from the last.
    let limit = max;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const it = items[i]!;
      ys[i] = Math.min(ys[i]!, limit - it.h);
      limit = ys[i]! - gap;
    }
    const next = new Map<string, { y: number; row: number }>();
    items.forEach((it, i) => next.set(it.key, { y: ys[i]!, row: it.row }));
    setPlace(next);
  }, [sig, u, rows, cols, top, bottom]);

  return (
    <div className="tvp-notes" data-side={side} ref={host}>
      <svg className="tvp-leaders" aria-hidden>
        {notes.map((n) => {
          const p = place.get(n.key);
          if (p === undefined) return null;
          const w = host.current?.clientWidth ?? 0;
          const reach = u * 3.5;
          const y0 = p.y + u * 1.1;
          // From the note's board-side edge to the board's edge, bending to the row.
          const [x0, x1, x2] =
            side === "left"
              ? [w - u * 0.2, w + reach * 0.45, w + reach]
              : [u * 0.2, -reach * 0.45, -reach];
          return (
            <g
              key={n.key}
              style={{ "--who": n.people[0]?.color } as CSSProperties}
            >
              <path
                className="tvp-leader"
                d={`M ${x0} ${y0} L ${x1} ${y0} L ${x2} ${p.row}`}
              />
              <circle
                className="tvp-leader-end"
                cx={x2}
                cy={p.row}
                r={u * 0.32}
              />
            </g>
          );
        })}
      </svg>
      {notes.map((n) => {
        const p = place.get(n.key);
        return (
          <div
            key={n.key}
            data-note={n.key}
            data-rest={n.resting || undefined}
            data-unplaced={p === undefined || undefined}
            className="tvp-note"
            style={
              {
                "--who": n.people[0]?.color,
                transform: `translateY(${p?.y ?? 0}px)`,
              } as CSSProperties
            }
          >
            <div className="tvp-note-meta">
              <span className="tvp-note-num">{n.label}</span>{" "}
              <span className="tvp-note-who">{names(n.people)}</span>
            </div>
            <p className="tvp-note-clue">
              {/* Chrome drops the clamp's ellipsis on end-aligned text, so the margin cuts by
                  hand: about three lines of this column. */}
              <Prose clue={n.clue} max={66} />
            </p>
          </div>
        );
      })}
    </div>
  );
}
