// The TV's live board: the solve screen's grid (CrosswordGrid, read-only: no selection, no
// presence pucks, no key path) with each person's newest word outlined over it in their colour
// (words.ts), at full while they typed or moved in the last minute and resting to a faint outline
// after (activity.ts). Fills, the room-check marks and the conflict flash come from the store as they do on
// the solve screen, and a pencil letter is graphite (D33), the same token as the clue view's squares.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { GameStore } from "../../store/gameStore";
import type { Puzzle } from "../../domain/types";
import { CrosswordGrid } from "../../ui/CrosswordGrid";
import { runRect } from "../../grid/paths";
import { UNIT, viewBoxOf, xOf, yOf } from "../../grid/units";
import type {
  BoardFlare,
  FlashEntry,
  PresenceEntry,
} from "../../ui/CrosswordGrid";
import type { NewestWord } from "./words";

/** Each next person on the same word sits this much further inside. */
const INSET_STEP = 3.4;
const NOOP = (): void => {};
const NO_PRESENCE: ReadonlyMap<number, readonly PresenceEntry[]> = new Map();
const NOBODY: ReadonlySet<string> = new Set();
const NO_PENCIL: ReadonlySet<number> = new Set();
const Grid = memo(CrosswordGrid);

export function LiveBoard({
  store,
  puzzle,
  fills,
  pencil = NO_PENCIL,
  words,
  resting = NOBODY,
  colorOf,
  flare = null,
}: {
  store: GameStore;
  /** With the standing check marks already in `wrong`. */
  puzzle: Puzzle;
  fills: ReadonlyMap<number, string>;
  /** Squares whose letter is pencil (D33): drawn in the TV's graphite, `--letter-pencil`. */
  pencil?: ReadonlySet<number>;
  words: readonly NewestWord[];
  /** People whose word rests: drawn as a faint outline with no lit square. */
  resting?: ReadonlySet<string>;
  /** A person's colour on the night ground. */
  colorOf: (userId: string) => string;
  /** A call to the room, lit on the board in the caller's colour (design/solve/FLARE.md F19). */
  flare?: BoardFlare | null;
}) {
  const [flashes, setFlashes] = useState<ReadonlyMap<number, FlashEntry>>(
    () => new Map(),
  );
  const nonce = useRef(0);
  useEffect(
    () =>
      store.subscribeFlash(({ cell, by }) => {
        nonce.current += 1;
        const entry = { color: colorOf(by), nonce: nonce.current };
        setFlashes((prev) => new Map(prev).set(cell, entry));
      }),
    [store, colorOf],
  );
  const onFlashEnd = useCallback((cell: number, n: number) => {
    setFlashes((prev) => {
      if (prev.get(cell)?.nonce !== n) return prev;
      const next = new Map(prev);
      next.delete(cell);
      return next;
    });
  }, []);

  return (
    <div className="tv-layer">
      <Grid
        puzzle={puzzle}
        fills={fills}
        pencil={pencil}
        selection={null}
        presence={NO_PRESENCE}
        flashes={flashes}
        flare={flare}
        onCellClick={NOOP}
        onFlashEnd={onFlashEnd}
      />
      <WordLayer
        puzzle={puzzle}
        words={words}
        resting={resting}
        colorOf={colorOf}
      />
    </div>
  );
}

function WordLayer({
  puzzle,
  words,
  resting,
  colorOf,
}: {
  puzzle: Puzzle;
  words: readonly NewestWord[];
  resting: ReadonlySet<string>;
  colorOf: (userId: string) => string;
}) {
  const shapes = useMemo(
    () =>
      words.map((w) => {
        const first = w.cells[0] ?? w.cell;
        const last = w.cells[w.cells.length - 1] ?? w.cell;
        const run = runRect(puzzle, first, last);
        const inset = 1.6 + w.inset * INSET_STEP;
        return (
          <g
            key={w.userId}
            className="tv-word-of"
            data-rest={resting.has(w.userId) || undefined}
            style={{ "--who": colorOf(w.userId) } as CSSProperties}
          >
            <rect
              className="tv-word-cell"
              x={xOf(puzzle, w.cell) + 3}
              y={yOf(puzzle, w.cell) + 3}
              width={UNIT - 6}
              height={UNIT - 6}
              rx={2.5}
            />
            <rect
              className="tv-word"
              x={run.x + inset}
              y={run.y + inset}
              width={Math.max(0, run.width - inset * 2)}
              height={Math.max(0, run.height - inset * 2)}
              rx={4}
            />
          </g>
        );
      }),
    [words, puzzle, colorOf, resting],
  );
  return (
    <svg className="tv-overlay" viewBox={viewBoxOf(puzzle)} aria-hidden>
      {shapes}
    </svg>
  );
}
