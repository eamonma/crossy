// A strip of boards as it plays over the board that was solved (PROTOCOL.md section 12, "A strip of boards"). From
// the lowest up: one canvas with the squares, the things, what the letters need and the dark; the board's own lines,
// numbers and letters; the letters that shine or leave; and whatever lies over the letters.
//
// Where a thing passes the grid the board steps back until all of it can be seen, and has come back to its place as
// the finish begins. It is one movement of the whole, so nothing in it has to know.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Puzzle } from "../../domain/types";
import { sameLetters } from "../../domain/letters";
import { useHands } from "../../grid/hands";
import { CrosswordGrid } from "../../ui/CrosswordGrid";
import { useTheme } from "../../ui/useTheme";
import type { Past } from "../drawn/board";
import { widthOf } from "../drawn/fit";
import { groundOf } from "../ground";
import { roomRound } from "../room";
import type { Room } from "../room";
import type { EndingShow } from "./show";
import { StripPainter } from "./stripPainter";
import { BACK_MS, pastOf } from "./stripPlay";
import type { StripPlay } from "./stripPlay";

const NOBODY = new Map<number, never>();
const NOOP = (): void => {};
/** The places that say nothing while an ending plays (ending.css), so it may be drawn over them. Under a phone's
 * board there is nothing yet either, until the finish begins. */
export const gone = (again: boolean): readonly string[] =>
  again || window.matchMedia(WIDE).matches
    ? ["band", "tray"]
    : ["band", "tray", "story"];
const WIDE = "(min-width: 48rem)";
const STEP_BACK_MS = 1100;
const STEP_BACK = "cubic-bezier(0.5, 0, 0.16, 1)";
const SKIPPED_MS = 320;
const COME_BACK = "cubic-bezier(0.5, 0, 0.2, 1)";

export function StripBoard({
  puzzle,
  letters: given,
  show,
  play,
  playing,
  again,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  show: EndingShow;
  play: StripPlay;
  playing: boolean;
  /** Over the finished board. */
  again: boolean;
}) {
  // The page makes them anew whenever anything in the room changes, and nothing here is to be made again for that.
  const [letters, setLetters] = useState(given);
  if (letters !== given && !sameLetters(letters, given)) setLetters(given);
  const stage = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const { theme, palette } = useTheme();
  const hands = useHands();
  const { cols, rows, blocks } = puzzle;
  const drawing = useRef<StripPainter | null>(null);
  const past = useMemo(
    () => pastOf(play.strip, { cols, rows }),
    [play, cols, rows],
  );
  const hasOver = play.things.some((thing) => thing.over === "letters");
  const hasLetters = play.strip.boards.some((b) => b.gone ?? b.lit);

  useLayoutEffect(() => {
    const board = stage.current;
    const ground = board && under.current && groundOf(under.current);
    if (!ground) return;
    const painter = new StripPainter(
      play,
      { cols, rows, blocks },
      letters,
      hands,
      past,
      ground,
      {
        board,
        under: under.current!,
        svg: board.querySelector<SVGSVGElement>("svg.board")!,
        letters: over.current,
        over: top.current,
      },
    );
    drawing.current = painter;
    painter.size();
    painter.prepare();
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) painter.size();
      first = false;
    });
    watch.observe(board);
    const off = show.onFrame(() => painter.tick());
    return () => {
      watch.disconnect();
      off();
      painter.close();
    };
  }, [show, play, letters, hands, past, cols, rows, blocks, theme, palette]);
  useLayoutEffect(() => {
    drawing.current?.plays(playing);
  });

  // Back, and then to its place again.
  useLayoutEffect(() => {
    const board = stage.current;
    if (!board || !playing || !play.passes) return;
    const away = stepBack(
      widthOf(board),
      { cols, rows },
      past,
      roomRound(board, gone(again)),
    );
    if (away === null) return;
    const home = "translate(0px, 0px) scale(1)";
    if (play.held) {
      board.style.transform = away;
      return () => void (board.style.transform = "");
    }
    let moving = board.animate([{ transform: home }, { transform: away }], {
      duration: STEP_BACK_MS,
      easing: STEP_BACK,
      fill: "both",
    });
    let back = false;
    const off = show.onFrame(() => {
      if (back || !play.done) return;
      back = true;
      const from = getComputedStyle(board).transform;
      moving.cancel();
      moving = board.animate([{ transform: from }, { transform: home }], {
        duration: BACK_MS,
        easing: COME_BACK,
        fill: "both",
      });
    });
    return () => {
      off();
      const from = getComputedStyle(board).transform;
      moving.cancel();
      // Skipped on the way, it goes home as the last board goes.
      if (!back)
        board.animate([{ transform: from }, { transform: home }], {
          duration: SKIPPED_MS,
          easing: COME_BACK,
        });
    };
  }, [show, play, playing, again, past, cols, rows]);

  const plainly = useMemo<Puzzle>(
    () => ({ ...puzzle, wrong: new Set<number>() }),
    [puzzle],
  );
  const grid = useMemo(
    () => (
      <CrosswordGrid
        puzzle={plainly}
        fills={letters}
        selection={null}
        presence={NOBODY}
        flashes={NOBODY}
        onCellClick={NOOP}
        onFlashEnd={NOOP}
        clear="drawn"
      />
    ),
    [plainly, letters],
  );
  return (
    <div ref={stage} className="ending-strip">
      <canvas ref={under} className="drawn-sheet" />
      {grid}
      {hasLetters && <canvas ref={over} className="drawn-sheet" />}
      {hasOver && <canvas ref={top} className="drawn-sheet" />}
    </div>
  );
}

const AIR = 10;
/** How the board stands when all that passes its grid is in the room there is, or null where it is already. */
export function stepBack(
  width: number,
  { cols, rows }: { readonly cols: number; readonly rows: number },
  [top, right, bottom, left]: Past | readonly number[],
  room: Room,
): string | null {
  // What it must not touch it must not seem to touch.
  const [over, beside, under, before] = room.map((side) =>
    Math.max(0, side - AIR),
  ) as unknown as Room;
  const unit = width / cols;
  const height = rows * unit;
  const size = Math.min(
    1,
    (width + before + beside) / ((cols + left! + right!) * unit),
    (height + over + under) / ((rows + top! + bottom!) * unit),
  );
  /** In the middle, and then as far from there as it has to be for both ends to be in sight. */
  const place = (
    length: number,
    first: number,
    last: number,
    room: number,
    after: number,
  ): number =>
    Math.min(
      length + after - (length + last * unit) * size,
      Math.max(first * unit * size - room, (length * (1 - size)) / 2),
    );
  const x = place(width, left!, right!, before, beside);
  const y = place(height, top!, bottom!, over, under);
  return size >= 1 && Math.abs(x) < 0.5 && Math.abs(y) < 0.5
    ? null
    : `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${size.toFixed(4)})`;
}
