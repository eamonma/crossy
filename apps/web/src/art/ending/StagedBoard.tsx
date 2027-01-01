// A show as it plays on the board that was solved (PROTOCOL.md section 12, "A show"): that board as it stood, and two
// canvases over it with whatever is no longer in its place (stagePainter.ts). It lies exactly on the board, at its
// size, so its first moment is the board. What goes past the grid is shown as far as there is room, and never makes
// the page scroll.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Show } from "@crossy/protocol/stage";
import type { Puzzle } from "../../domain/types";
import { sameLetters } from "../../domain/letters";
import { useHands } from "../../grid/hands";
import { CrosswordGrid } from "../../ui/CrosswordGrid";
import { useTheme } from "../../ui/useTheme";
import { roomRound } from "../room";
import type { Room } from "../room";
import type { EndingShow } from "./show";
import { FAR, StagePainter } from "./stagePainter";
import type { StagePlay } from "./stagePlay";
import { gone } from "./StripBoard";

const NOBODY = new Map<number, never>();
const NOOP = (): void => {};
const NONE: Room = [0, 0, 0, 0];

/** How much room a show may want on each side, in squares. Much of what it says is relative, so this is at most. */
export function reachOf({ props, events }: Show): number {
  if (props.length > 0) return FAR;
  return events.reduce(
    (most, { who, to, by, hop = 0, size = 1, swing, turn = 0, shake = 0 }) => {
      if (to !== undefined || swing !== undefined) return FAR;
      if (who?.includes("board") && (turn !== 0 || size > 1)) return FAR;
      const goes = Math.max(0, ...(by ?? []).map(Math.abs));
      return Math.min(FAR, Math.max(most, goes + hop + size + shake));
    },
    0,
  );
}

export function StagedBoard({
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
  play: StagePlay;
  playing: boolean;
  /** Over the finished board. */
  again: boolean;
}) {
  // The page makes them anew whenever anything in the room changes, and nothing here is to be made again for that.
  const [letters, setLetters] = useState(given);
  if (letters !== given && !sameLetters(letters, given)) setLetters(given);
  const place = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const floor = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const { theme, palette } = useTheme();
  const hands = useHands();
  const [room, setRoom] = useState<Room>(NONE);
  const painting = useRef<StagePainter | null>(null);
  const turns = play.show.events.some(({ who }) => who?.includes("board"));

  useLayoutEffect(() => {
    const at = place.current;
    if (at === null || board.current === null) return;
    const painter = new StagePainter(play, puzzle, letters, hands, {
      board: board.current,
      floor: floor.current!,
      top: top.current!,
    });
    painting.current = painter;
    const reach = reachOf(play.show);
    const size = (): void => {
      const most = (reach * at.getBoundingClientRect().width) / puzzle.cols;
      const now = roomRound(at, gone(again)).map((px) =>
        Math.min(px, most),
      ) as unknown as Room;
      setRoom((was) => (now.every((px, i) => px === was[i]) ? was : now));
      painter.size(now);
    };
    size();
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) size();
      first = false;
    });
    watch.observe(at);
    watch.observe(document.documentElement);
    const off = show.onFrame(() => painter.tick());
    return () => {
      watch.disconnect();
      off();
      painter.close();
    };
  }, [show, play, letters, hands, puzzle, theme, palette, again]);
  // Less motion has no clock that runs, so what it holds is drawn as it begins.
  useLayoutEffect(() => {
    if (playing) painting.current?.draw();
  }, [playing]);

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
      />
    ),
    [plainly, letters],
  );
  const inset = (by: 1 | -1) => ({
    inset: room.map((px) => `${by * px}px`).join(" "),
  });
  return (
    <div ref={place} className="ending-pictures">
      <div className="ending-room" style={inset(-1)}>
        <div className="ending-pictures" style={inset(1)}>
          <div
            ref={board}
            className="ending-stage"
            style={turns ? { willChange: "transform" } : undefined}
          >
            {grid}
            <canvas ref={floor} className="ending-floor" />
            <canvas ref={top} className="drawn-sheet" />
          </div>
        </div>
      </div>
    </div>
  );
}
