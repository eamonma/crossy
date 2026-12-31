// The board an ending turns into: the squares, the letters as they were filled in, and the maker's pictures
// under and over them (PROTOCOL.md section 12, "A picture on the board"). It covers the board it stands on,
// so nobody's colour, cursor or word is in the picture. It comes and goes by a fade and never moves a thing.
//
//   EndingPlay   over the solve as it stood, while the finish waits
//   EndingRest   over the finished board at rest: the last picture, or a replay. It steps aside for the
//                solve played back, a word opened and a person's squares.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Puzzle } from "../../domain/types";
import { squaresPath } from "../../grid/paths";
import { viewBoxOf } from "../../grid/units";
import { CrosswordGrid } from "../../ui/CrosswordGrid";
import { useTheme } from "../../ui/useTheme";
import { ArtUnder, measure, useBoardArt } from "../BoardArt";
import type { BoardArt, Drawn } from "../BoardArt";
import { FULL_VEIL } from "../veil";
import { useEnding, useEndingShow, useEndingUp } from "./EndingProvider";
import type { EndingPiece, EndingShow } from "./show";
import "./ending.css";

const NOBODY = new Map<number, never>();
const NOOP = (): void => {};
const NO_ART: BoardArt = [];

interface BoardProps {
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
}

export function EndingPlay(board: BoardProps) {
  const { shows, again } = useEnding();
  const playing = shows === "playing" && !again;
  // Once there it stays as it is, and goes with the board it lies on.
  const [came, setCame] = useState(playing);
  if (playing && !came) setCame(true);
  return came ? <EndingBoard {...board} shown fades still={false} /> : null;
}

export function EndingRest({
  aside = false,
  ...board
}: BoardProps & {
  /** The board shows something other than the finish. */
  aside?: boolean;
}) {
  const show = useEndingShow();
  const { shows } = useEnding();
  const shown = useEndingUp(aside);
  // The finished board is drawn with it, or it comes up over a board that was there.
  const [fades] = useState(!shown);
  const [came, setCame] = useState(shown);
  if (shown && !came) setCame(true);
  useEffect(() => {
    if (aside) show?.aside();
  }, [show, aside]);
  return came ? (
    <EndingBoard
      {...board}
      shown={shown}
      fades={fades}
      still={shows !== "playing"}
    />
  ) : null;
}

function EndingBoard({
  puzzle,
  letters,
  shown,
  fades,
  still,
}: BoardProps & {
  shown: boolean;
  fades: boolean;
  /** The last picture, whatever plays elsewhere. */
  still: boolean;
}) {
  const show = useEndingShow();
  const { pieces } = useEnding();
  const under = pieces.filter(({ over }) => !over);
  const over = pieces.filter((piece) => piece.over);
  const { cols, rows, blocks } = puzzle;
  const plainly = useMemo<Puzzle>(
    () => ({ ...puzzle, wrong: new Set<number>() }),
    [puzzle],
  );
  const art = useBoardArt();
  if (show === null) return null;
  const pictures = (of: readonly EndingPiece[]) => (
    <Pictures show={show} pieces={of} still={still} cols={cols} rows={rows} />
  );
  return (
    <div
      className="ending ph-no-capture"
      data-shown={shown || undefined}
      data-fades={fades || undefined}
      aria-hidden
    >
      {under.length > 0 && (
        <>
          <svg className="ending-under" viewBox={viewBoxOf(puzzle)}>
            <ArtUnder
              cols={cols}
              rows={rows}
              blocks={blocks}
              art={art ?? NO_ART}
              veiled={false}
            />
          </svg>
          {pictures(under)}
          <Veil show={show} puzzle={puzzle} under={under} still={still} />
        </>
      )}
      <CrosswordGrid
        puzzle={plainly}
        fills={letters}
        selection={null}
        presence={NOBODY}
        flashes={NOBODY}
        onCellClick={NOOP}
        onFlashEnd={NOOP}
        clear={under.length > 0}
      />
      {over.length > 0 && pictures(over)}
    </div>
  );
}

/** How far a picture passes the grid on each side, in squares. */
function past(
  pieces: readonly EndingPiece[],
  cols: number,
  rows: number,
): readonly [top: number, right: number, bottom: number, left: number] {
  const most = (of: (piece: EndingPiece) => number): number =>
    Math.max(0, ...pieces.map(of));
  return [
    most(({ frame }) => -frame.y),
    most(({ frame }) => frame.x + frame.w - cols),
    most(({ frame }) => frame.y + frame.h - rows),
    most(({ frame }) => -frame.x),
  ];
}

/** How far each side of the board is from what stands next to it, in px, never less than none: the room's
 * other places on a desk, and what scrolls the board on a phone. The row under the board gives up half of
 * itself, since it has nothing at its top edge. */
function roomRound(
  board: Element,
): readonly [top: number, right: number, bottom: number, left: number] {
  const at = board.getBoundingClientRect();
  let [top, right, bottom, left] = [Infinity, Infinity, Infinity, Infinity];
  const within = (box: DOMRect): void => {
    // A place that lends its children to the frame has no box of its own.
    if (box.width === 0) return;
    top = Math.min(top, at.top - box.top);
    right = Math.min(right, box.right - at.right);
    bottom = Math.min(bottom, box.bottom - at.bottom);
    left = Math.min(left, at.left - box.left);
  };
  within(document.documentElement.getBoundingClientRect());
  const frame = board.closest(".solve-frame");
  const stage = board.closest(".board-stage");
  if (frame !== null) within(frame.getBoundingClientRect());
  if (stage !== null) within(stage.getBoundingClientRect());
  for (const place of frame?.querySelectorAll("[data-place]") ?? []) {
    if (place.contains(board)) continue;
    const box = place.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    const spare =
      place.getAttribute("data-place") === "tray" ? box.height / 2 : 0;
    if (box.left < at.right && box.right > at.left) {
      if (box.bottom <= at.top + 1) top = Math.min(top, at.top - box.bottom);
      if (box.top >= at.bottom - 1)
        bottom = Math.min(bottom, box.top + spare - at.bottom);
    }
    if (box.top < at.bottom && box.bottom > at.top) {
      if (box.right <= at.left + 1) left = Math.min(left, at.left - box.right);
      if (box.left >= at.right - 1)
        right = Math.min(right, box.left - at.right);
    }
  }
  return [
    Math.max(0, top),
    Math.max(0, right),
    Math.max(0, bottom),
    Math.max(0, left),
  ];
}

/** Pictures laid on the board, each where its frame says. What passes the grid's edge is shown as far as
 * there is room round the board, and never makes the page scroll. */
function Pictures({
  show,
  pieces,
  still,
  cols,
  rows,
}: {
  show: EndingShow;
  pieces: readonly EndingPiece[];
  still: boolean;
  cols: number;
  rows: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<readonly number[]>([0, 0, 0, 0]);
  const reach = past(pieces, cols, rows).join(" ");
  useLayoutEffect(() => {
    const board = ref.current;
    if (board === null) return;
    const read = (): void => {
      const { width } = board.getBoundingClientRect();
      const free = roomRound(board);
      setRoom((was) => {
        const now = reach
          .split(" ")
          .map((squares, i) =>
            Math.min(free[i]!, Number(squares) * (width / cols)),
          );
        return now.every((px, i) => px === was[i]) ? was : now;
      });
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(board);
    watch.observe(document.documentElement);
    return () => watch.disconnect();
  }, [reach, cols]);
  return (
    <div ref={ref} className="ending-pictures">
      <div
        className="ending-room"
        style={{ inset: room.map((px) => `${-px}px`).join(" ") }}
      >
        <div
          className="ending-pictures"
          style={{ inset: room.map((px) => `${px}px`).join(" ") }}
        >
          {pieces.map((piece, i) => (
            <Picture
              key={i}
              show={show}
              piece={piece}
              still={still}
              cols={cols}
              rows={rows}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Picture({
  show,
  piece,
  still,
  cols,
  rows,
}: {
  show: EndingShow;
  piece: EndingPiece;
  still: boolean;
  cols: number;
  rows: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { shows } = useEnding();
  useLayoutEffect(() => {
    const canvas = ref.current;
    const paint = canvas?.getContext("2d");
    if (!canvas || !paint) return;
    const draw = (): void => {
      const box = canvas.getBoundingClientRect();
      const [w, h] = [box.width, box.height].map((side) =>
        Math.max(1, Math.round(side * window.devicePixelRatio)),
      ) as [number, number];
      // A canvas that is given a size, even its own, is wiped.
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      paint.imageSmoothingQuality = "high";
      piece.draw(paint, w, h, still);
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(canvas);
    const off = show.onFrame(draw);
    return () => {
      watch.disconnect();
      off();
    };
  }, [show, piece, still, shows]);
  const { x, y, w, h } = piece.frame;
  const style: CSSProperties = {
    left: `${(x / cols) * 100}%`,
    top: `${(y / rows) * 100}%`,
    width: `${(w / cols) * 100}%`,
    height: `${(h / rows) * 100}%`,
  };
  return <canvas ref={ref} className="ending-picture" style={style} />;
}

/** How often the veil is measured while a picture moves under the letters, in ms. */
const MEASURE_MS = 250;

/** What the letters need between them and the pictures under them (veil.ts). While these move it only ever
 * grows, so that it never flickers. */
function Veil({
  show,
  puzzle,
  under,
  still,
}: {
  show: EndingShow;
  puzzle: Puzzle;
  under: readonly EndingPiece[];
  still: boolean;
}) {
  const ref = useRef<SVGPathElement>(null);
  const [veil, setVeil] = useState(FULL_VEIL);
  const art = useBoardArt();
  const { theme, palette } = useTheme();
  const { shows } = useEnding();
  const layers = useRef(under);
  layers.current = under;
  useLayoutEffect(() => {
    let [least, last] = [0, -Infinity];
    const read = (): void => {
      if (ref.current === null) return;
      last = performance.now();
      const all: Drawn[] = [
        ...(art ?? NO_ART),
        ...layers.current.flatMap((piece) => {
          const image = piece.standing(still);
          return image === null ? [] : [{ image, frame: piece.frame }];
        }),
      ];
      least = Math.max(least, measure(ref.current, puzzle, all));
      setVeil(least);
    };
    const frame = requestAnimationFrame(read);
    const off = still
      ? NOOP
      : show.onFrame(() => {
          if (performance.now() - last >= MEASURE_MS) read();
        });
    return () => {
      cancelAnimationFrame(frame);
      off();
    };
  }, [show, puzzle, art, still, shows, theme, palette]);
  const open = useMemo(
    () =>
      new Set(
        Array.from({ length: puzzle.cols * puzzle.rows }, (_, i) => i).filter(
          (cell) => !puzzle.blocks.has(cell),
        ),
      ),
    [puzzle],
  );
  return (
    <svg className="ending-under" viewBox={viewBoxOf(puzzle)}>
      <path
        ref={ref}
        className="ending-veil"
        d={squaresPath(puzzle, open)}
        fill="var(--cell-default)"
        fillOpacity={veil}
      />
    </svg>
  );
}
