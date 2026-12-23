// Snake as it is drawn and steered: one drawing exactly over the board's squares, in the board's own
// units, that takes no press. Nothing in it is a letter or a number, since on this grid one could be taken
// for an answer. It is drawn only while the snake is going, and only while the page can be seen.
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { CSSProperties, ReactNode } from "react";
import { UNIT } from "../../grid/units";
import { DOWN, LEFT, RIGHT, UP } from "./snake";
import type { Dir, Treat } from "./snake";
import type { Table } from "./table";
import "./snake.css";

const KEYS: Readonly<Record<string, Dir>> = {
  ArrowUp: UP,
  ArrowRight: RIGHT,
  ArrowDown: DOWN,
  ArrowLeft: LEFT,
  KeyW: UP,
  KeyD: RIGHT,
  KeyS: DOWN,
  KeyA: LEFT,
};
/** What keeps the arrow keys for itself. */
const KEEPS =
  "input, textarea, select, [contenteditable], [role=radio], [role=dialog], [role=menu]";
/** How far a finger goes before it is a turn. */
const SWIPE = 16;
/** Where he looks. */
const LOOK: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

type Point = readonly [x: number, y: number];

/** Where the snake is at this moment, between two squares. */
export function shapeOf({
  level: { size },
  snake,
  before: was,
  part,
  goes,
}: Pick<Table, "level" | "snake" | "before" | "part" | "goes">): {
  readonly head: Point;
  /** From the head to the tail, as a path. It breaks where the snake goes over an edge. */
  readonly body: string;
} {
  const wide = size * UNIT;
  const middle = (cell: number): Point => [
    ((cell % size) + 0.5) * UNIT,
    (Math.floor(cell / size) + 0.5) * UNIT,
  ];
  /** The short way, which may be over an edge. */
  const near = (d: number): number =>
    Math.abs(d) > wide / 2 ? d - Math.sign(d) * wide : d;
  const between = (a: number, b: number, share: number): Point => {
    const [ax, ay] = middle(a);
    const [bx, by] = middle(b);
    return [ax + near(bx - ax) * share, ay + near(by - ay) * share];
  };

  const { cells } = snake;
  const share = goes ? Math.min(1, part) : 1;
  const before = snake.stalled || snake.dir === null ? cells : was;
  const from = before[0];
  const head =
    from === undefined || from === cells[0]
      ? middle(cells[0]!)
      : between(from, cells[0]!, share);
  const line: Point[] = [head, ...cells.slice(1).map(middle)];
  const [tail, end] = [before.at(-1), cells.at(-1)!];
  if (tail !== undefined && tail !== end && cells.length > 1)
    line.push(between(end, tail, 1 - share));

  let body = "";
  line.forEach(([x, y], i) => {
    const last = line[i - 1];
    if (last === undefined) {
      body += `M${x} ${y}`;
      return;
    }
    const [dx, dy] = [near(x - last[0]), near(y - last[1])];
    body += `L${last[0] + dx} ${last[1] + dy}`;
    // Out at one side, and in at the other.
    if (Math.abs(dx - (x - last[0])) > 1 || Math.abs(dy - (y - last[1])) > 1)
      body += `M${x - dx} ${y - dy}L${x} ${y}`;
  });
  return { head, body };
}

/** From the posters' world, drawn in code. */
const TREATS: Readonly<Record<Treat, ReactNode>> = {
  ham: (
    <g transform="rotate(-29)">
      <path
        className="bone"
        d="M7-2.600h7.500a2.9 2.9 0 1 1 2.6 2.600a2.9 2.9 0 1 1-2.6 2.600h-7.500z"
      />
      <ellipse className="rind" cx={-2} rx={12.5} ry={9.5} />
      <ellipse className="fat" cx={-4.5} rx={8.6} ry={7.6} />
      <ellipse className="meat" cx={-4.5} rx={6.6} ry={5.7} />
      <circle className="bone-end" cx={-4.5} r={1.9} />
    </g>
  ),
  shrimp: (
    <g>
      <path className="shell-edge" d="M-6.1-3.500A7.6 7.6 0 1 1-1 8.5" />
      <path className="shell" d="M-6.1-3.500A7.6 7.6 0 1 1-1 8.5" />
      <path
        className="shell-lines"
        d="M-.1-3.600L-.3-10M3.2-2.300L7.7-6.900M4.6 1h6.400M3.2 4.300L7.7 8.9"
      />
      <path className="tail" d="M-1.5 8.600L-9 5.6-6.6 9l-3 3.600z" />
      <path className="feeler" d="M-7-4.600Q-13-8-12-13M-6-5Q-9-11-5-14" />
      <circle className="eye" cx={-4.6} cy={-5.2} r={1.5} />
    </g>
  ),
  can: (
    <g>
      <path className="tin" d="M-9-8V9A9 3.2 0 0 0 9 9V-8z" />
      <path className="label" d="M-9-2.600H9v7H-9z" />
      <ellipse className="lid" cy={-8} rx={9} ry={3.4} />
      <ellipse className="ring" cx={1.5} cy={-8.2} rx={3.2} ry={1.3} />
    </g>
  ),
};

export function SnakeBoard({
  table,
  color,
  leaving,
}: {
  table: Table;
  /** The player's own, as the room will have it. */
  color: string;
  /** The puzzle is ready and the snake has stood for its moment. */
  leaving: boolean;
}) {
  const { food, moved, eaten, crashes, lost } = useSyncExternalStore(
    table.subscribe,
    table.getSnapshot,
  );
  const { size } = table.level;
  const wide = size * UNIT;
  const svg = useRef<SVGSVGElement>(null);

  // Steering. Keys are heard anywhere on the page but in a field, and swipes on the board and the open
  // space beside or under it, where a thumb hides nothing.
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const dir = KEYS[e.code];
      if (dir === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest(KEEPS) !== null)
        return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) table.steer(dir);
    };
    const pad = svg.current!.closest<HTMLElement>(".slop-body")!;
    let from: { x: number; y: number; id: number } | null = null;
    let swiped = false;
    const down = (e: PointerEvent): void => {
      swiped = false;
      if ((e.target as Element).closest(".slop-slab") === null)
        from = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const move = (e: PointerEvent): void => {
      if (from === null || e.pointerId !== from.id) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      if (Math.abs(dx) > Math.abs(dy)) table.steer(dx > 0 ? RIGHT : LEFT);
      else table.steer(dy > 0 ? DOWN : UP);
      // One long stroke can turn more than once.
      from = { ...from, x: e.clientX, y: e.clientY };
      swiped = true;
    };
    const up = (): void => {
      from = null;
    };
    // The end of a swipe is not a press on a square.
    const click = (e: MouseEvent): void => {
      if (swiped) e.stopPropagation();
      swiped = false;
    };
    window.addEventListener("keydown", key, { capture: true });
    pad.addEventListener("pointerdown", down);
    pad.addEventListener("click", click, { capture: true });
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("keydown", key, { capture: true });
      pad.removeEventListener("pointerdown", down);
      pad.removeEventListener("click", click, { capture: true });
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [table]);

  // Drawing. A frame is asked for only while the snake goes; a hidden page is given none.
  useEffect(() => {
    const on = svg.current!;
    const lines = on.querySelectorAll<SVGPathElement>("[data-part=snake]");
    const heads = on.querySelectorAll<SVGGElement>("[data-part=head]");
    const pupils = on.querySelectorAll<SVGGElement>("[data-part=look]");
    const draw = (): void => {
      const { head, body } = shapeOf(table);
      for (const line of lines) line.setAttribute("d", body);
      const [x, y] = head;
      // A head going over an edge comes in at the other side as it goes.
      const over = (at: number): number =>
        at < UNIT / 2 ? wide : at > wide - UNIT / 2 ? -wide : 0;
      heads[0]!.setAttribute("transform", `translate(${x} ${y})`);
      heads[1]!.setAttribute(
        "transform",
        `translate(${x + over(x)} ${y + over(y)})`,
      );
      const { dir } = table.snake;
      const [lx, ly] = dir === null ? [0, 0] : LOOK[dir]!;
      for (const look of pupils)
        look.setAttribute("transform", `translate(${lx * 3.4} ${ly * 3.4})`);
    };
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number): void => {
      // A page that was away comes back to where it was.
      if (last !== null) table.advance(Math.min(0.1, (now - last) / 1000));
      last = now;
      draw();
      if (table.goes) frame = requestAnimationFrame(tick);
    };
    draw();
    if (table.goes) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // Begins again with the first move, and draws where a press put it.
  }, [table, wide, moved, food]);

  return (
    <svg
      ref={svg}
      className="slop-snake"
      viewBox={`0 0 ${wide} ${wide}`}
      aria-hidden
      data-testid="slop-snake"
      data-leaving={leaving || undefined}
    >
      {food.map(({ cell, is }) => (
        <g
          key={cell}
          className="slop-treat"
          transform={`translate(${((cell % size) + 0.5) * UNIT} ${(Math.floor(cell / size) + 0.5) * UNIT})`}
        >
          {TREATS[is]}
        </g>
      ))}
      <g key={crashes} fill={color}>
        {lost.map((cell, i) => (
          <rect
            key={`${cell} ${i}`}
            className="slop-lost"
            x={((cell % size) + 0.5) * UNIT - 9}
            y={(Math.floor(cell / size) + 0.5) * UNIT - 9}
            width={18}
            height={18}
            style={
              {
                "--x": `${Math.sin(i * 2.4) * 16}px`,
                "--y": `${Math.cos(i * 1.7) * 16}px`,
              } as CSSProperties
            }
          />
        ))}
      </g>
      <path data-part="snake" className="slop-snake-edge" />
      <path data-part="snake" className="slop-snake-body" stroke={color} />
      {[0, 1].map((copy) => (
        <g key={copy} data-part="head">
          {eaten > 0 && <circle key={eaten} className="slop-ate" r={17} />}
          <g key={`crash ${crashes}`} data-hurt={crashes > 0 || undefined}>
            <rect
              className="slop-snake-head"
              x={-15.5}
              y={-15.5}
              width={31}
              height={31}
              rx={6}
              fill={color}
            />
            <circle className="white" cx={-7.2} cy={-2} r={6.2} />
            <circle className="white" cx={7.2} cy={-2} r={6.2} />
            <g data-part="look" className="pupil">
              <circle cx={-7.2} cy={-2} r={3.1} />
              <circle cx={7.2} cy={-2} r={3.1} />
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}
