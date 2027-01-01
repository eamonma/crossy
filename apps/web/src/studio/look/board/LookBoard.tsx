// The large board of the Look step: a dressed puzzle at whatever moment the clock says, with all its letters. It is one
// tab stop, read square by square (grid/AccessGrid.tsx), and takes a hand for whatever the step is doing.
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  KeyboardEvent,
  PointerEvent,
  ReactNode,
  RefObject,
} from "react";
import type { Past } from "../../../art/drawn/board";
import { groundOf } from "../../../art/ground";
import { AccessGrid } from "../../../grid/AccessGrid";
import { CrosswordGrid } from "../../../ui/CrosswordGrid";
import { useTheme } from "../../../ui/useTheme";
import type { Play } from "../play";
import type { Board, Scene } from "../scene";
import { MomentPainter } from "./momentPainter";

const NOBODY = new Map<number, never>();
const NOOP = (): void => {};
/** Room round all of it, in squares: for the grid's own line, and for a corner to take hold of. */
const AIR = 0.35;

/** The board's lines, numbers and letters. They change with the grid alone. */
const Letters = memo(function Letters({ board }: { board: Board }) {
  return (
    <div aria-hidden className="sl-letters">
      <CrosswordGrid
        puzzle={board.puzzle}
        fills={board.letters}
        selection={null}
        presence={NOBODY}
        flashes={NOBODY}
        onCellClick={NOOP}
        onFlashEnd={NOOP}
        clear="drawn"
      />
    </div>
  );
});

export interface LookBoardProps {
  readonly scene: Scene;
  readonly play: Play;
  /** The board shown while the clock is off. */
  readonly k: number;
  readonly label: string;
  /** Every square in words. */
  readonly names: readonly string[];
  /** The square the keyboard is on, drawn while it is in use. */
  readonly cursor: number;
  readonly grid: RefObject<HTMLDivElement | null>;
  /** A hand is moving something, so the board stays where it is. */
  readonly steady: boolean;
  readonly mode: "pick" | "paint" | "letters";
  readonly onKeyDown: (e: KeyboardEvent) => void;
  readonly hand: {
    readonly onPointerDown: (e: PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (e: PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (e: PointerEvent<HTMLElement>) => void;
    readonly onPointerCancel: () => void;
  };
  /** Drawn over the board, in shares of the grid. */
  readonly children?: ReactNode;
}

export function LookBoard({
  scene,
  play,
  k,
  label,
  names,
  cursor,
  grid,
  steady,
  mode,
  onKeyDown,
  hand,
  children,
}: LookBoardProps) {
  const stage = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const { theme, palette } = useTheme();
  const { board } = scene;
  const { cols, rows } = board.puzzle;

  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stage.current!;
    const see = (): void => setRoom({ w: el.clientWidth, h: el.clientHeight });
    see();
    const watch = new ResizeObserver(see);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // Something carried past the edge does not shrink the board under the hand that carries it.
  const kept = useRef<Past>(scene.past);
  if (!steady) kept.current = scene.past;
  const around = kept.current.map((v) => v + AIR) as unknown as Past;
  const [top, right, bottom, left] = around;
  const unit = Math.max(
    0,
    Math.min(room.w / (cols + left + right), room.h / (rows + top + bottom)),
  );
  const at: CSSProperties = {
    width: unit * cols,
    height: unit * rows,
    left: (room.w - unit * (cols + left + right)) / 2 + unit * left,
    top: (room.h - unit * (rows + top + bottom)) / 2 + unit * top,
  };

  const painter = useRef<MomentPainter | null>(null);
  // What is drawn past the grid is what a room draws there, and the air round it is only air.
  const size = useRef<Past>(scene.past);
  size.current = scene.past;
  const show = useRef<() => void>(NOOP);
  show.current = () => {
    const { ms, playing } = play.read();
    painter.current?.draw(ms ?? scene.starts[k] ?? 0, playing);
  };
  const ready = unit > 0;
  useLayoutEffect(() => {
    if (!ready) return;
    let made: MomentPainter | null = null;
    const make = (): void => {
      const ground = groundOf(under.current!);
      if (ground === null) return;
      painter.current?.close();
      made = painter.current = new MomentPainter(scene, ground, {
        board: grid.current!,
        under: under.current!,
        letters: over.current!,
      });
      made.size(size.current);
      show.current();
    };
    make();
    return () => made?.close();
  }, [scene, grid, ready]);
  // A theme is put on the page a moment after this hears of it.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const frame = requestAnimationFrame(() => {
      const ground = groundOf(under.current!);
      if (ground === null) return;
      painter.current?.close();
      painter.current = new MomentPainter(scene, ground, {
        board: grid.current!,
        under: under.current!,
        letters: over.current!,
      });
      painter.current.size(size.current);
      show.current();
    });
    return () => cancelAnimationFrame(frame);
    // The scene is the effect's above.
  }, [theme, palette]);
  const reach = scene.past.join(" ");
  useLayoutEffect(() => {
    painter.current?.size(size.current);
    show.current();
  }, [unit, reach]);
  useLayoutEffect(() => show.current(), [k]);
  useEffect(() => play.subscribe(() => show.current()), [play]);

  const letters = useMemo(() => <Letters board={board} />, [board]);
  return (
    <div ref={stage} className="sl-stage" data-mode={mode} {...hand}>
      <AccessGrid
        ref={grid}
        shape={board.puzzle}
        label={label}
        names={names}
        active={cursor}
        className="sl-grid"
        style={at}
        onKeyDown={onKeyDown}
      >
        <canvas ref={under} className="drawn-sheet" aria-hidden />
        {letters}
        <canvas ref={over} className="drawn-sheet" aria-hidden />
        <span
          className="sl-cursor"
          aria-hidden
          style={{
            left: `${((cursor % cols) / cols) * 100}%`,
            top: `${(Math.floor(cursor / cols) / rows) * 100}%`,
            width: `${100 / cols}%`,
            height: `${100 / rows}%`,
          }}
        />
        {children}
      </AccessGrid>
    </div>
  );
}
