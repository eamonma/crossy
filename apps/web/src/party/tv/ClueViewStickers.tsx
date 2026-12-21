// The room's reactions in the clue view, which has no board (stickerHomes.ts decides where each
// stands). A sticker lands on its square in a clue on screen, centred down the square so that even
// at the entrance's balloon it clears the clue's text above, scattered a little along the row and
// tilted as on the board. A square no clue on screen holds sends it to the rail by the clock. The
// sticker is the board's own (ReactionStickers' StickerAt), with its shout, its tilt, its fade on
// the TV's clock and its count under Reduce Motion. A finish's fountains never rise here: the
// clue view leaves the screen when the room finishes.
//
// A sticker keeps its home while that clue is on screen, so nothing standing moves. When a page
// turns or its clue fills, it is placed again by the same rule (a square on the new page, else
// the rail) with its shout, as a sticker moved to a new square is on the board: never lost while
// it stands. One in the rail keeps its slot.
//
// While a call to the room stands over the clue view (TvCall.tsx), the clues step back to 5% and
// the call takes the middle of the frame. Nothing moves then: a sticker on a square steps back
// with its clue and returns with it, and one sent during the call stands in the rail, which the
// call leaves clear, never on a faded square or over the call.
import { useMemo, useRef } from "react";
import type { CSSProperties } from "react";
import type { Clue } from "../../domain/types";
import type { ReactionEntry } from "../../reactions/reactionModel";
import {
  STICKER_PILE_CAP,
  StickerAt,
  seedOf,
  stickerTilt,
} from "../../reactions/ReactionStickers";
import { nextHome, railSlots } from "./stickerHomes";
import type { StickerSpot } from "./stickerHomes";
import {
  TV_REACTION_DECAY_MS,
  TV_SQUARE_STICKER_SCALE,
  TV_STICKER_SCALE,
} from "./tvReactions";
import type { NewestWord } from "./words";

/** Stickers by clue key, then by square, oldest first, the newest four on a square. */
export type SquareStickerMap = ReadonlyMap<
  string,
  ReadonlyMap<number, readonly ReactionEntry[]>
>;

export interface ClueStickers {
  readonly onSquares: SquareStickerMap;
  /** The rail's stickers, each with the slot it holds from the clock outward. */
  readonly rail: readonly {
    readonly entry: ReactionEntry;
    readonly slot: number;
  }[];
}

const NONE: ClueStickers = { onSquares: new Map(), rail: [] };

/**
 * Where each standing reaction is in the clue view. `shown` is the clues on screen in screen
 * order, or null while the clue view is not up or has not yet measured its page: then nothing
 * takes a home, so no sticker is sent to the rail for want of a layout.
 */
export function useClueStickers(
  entries: readonly ReactionEntry[],
  shown: readonly Clue[] | null,
  words: readonly NewestWord[],
  /** A call to the room stands over the clue view (stickerHomes.ts nextHome `hold`). */
  calling = false,
): ClueStickers {
  const homes = useRef(new Map<string, StickerSpot>());
  const slots = useRef<ReadonlyMap<string, number>>(new Map());
  return useMemo(() => {
    if (shown === null) return NONE;
    const next = new Map<string, StickerSpot>();
    for (const e of entries)
      next.set(
        e.key,
        nextHome(homes.current.get(e.key), e, shown, words, calling),
      );
    homes.current = next;

    const piles = new Map<string, Map<number, ReactionEntry[]>>();
    const railed: ReactionEntry[] = [];
    for (const e of [...entries].sort((a, b) => a.at - b.at)) {
      const clue = next.get(e.key)?.clue ?? null;
      if (clue === null) {
        railed.push(e);
        continue;
      }
      const squares = piles.get(clue) ?? new Map<number, ReactionEntry[]>();
      piles.set(clue, squares);
      squares.set(e.cell, [...(squares.get(e.cell) ?? []), e]);
    }
    for (const squares of piles.values())
      for (const [cell, pile] of squares)
        squares.set(cell, pile.slice(-STICKER_PILE_CAP));
    slots.current = railSlots(
      slots.current,
      railed.map((e) => e.key),
    );
    return {
      onSquares: piles,
      rail: railed.map((entry) => ({
        entry,
        slot: slots.current.get(entry.key) ?? 0,
      })),
    };
  }, [entries, shown, words, calling]);
}

/** How far along its row a sticker sits off its square's centre, in percent of the square:
 * seeded by its key, so it never moves while it stands. */
function along(key: string): number {
  return ((seedOf(key) >> 1) % 25) - 12;
}

function layer(scale: number, reduced: boolean) {
  return {
    "data-reduced": reduced || undefined,
    style: {
      // One square is the layer: the glyph is sized against it (styles.css .sticker-pop).
      "--board-cols": 1,
      "--sticker-scale": scale,
      // The CSS fade and the model's clock are one number.
      "--sticker-life": `${TV_REACTION_DECAY_MS}ms`,
    } as CSSProperties,
  };
}

/** The stickers on one square of a clue's row. */
export function SquareStickers({
  entries,
  reduced,
}: {
  entries: readonly ReactionEntry[];
  reduced: boolean;
}) {
  return (
    <div
      className="board-stickers tv-clue-stickers"
      aria-hidden
      {...layer(TV_SQUARE_STICKER_SCALE, reduced)}
    >
      {entries.map((e) => (
        <StickerAt
          key={e.key}
          entry={e}
          left={50 + along(e.key)}
          top={50}
          tilt={stickerTilt(e.key)}
          counted={reduced}
        />
      ))}
    </div>
  );
}

/** The rail by the clock: the stickers whose square no clue on screen holds, each in its slot. */
export function StickerRail({
  rail,
  reduced,
}: {
  rail: ClueStickers["rail"];
  reduced: boolean;
}) {
  if (rail.length === 0) return null;
  return (
    <div className="tv-open-rail" aria-hidden>
      {rail.map(({ entry, slot }) => {
        const l = layer(TV_STICKER_SCALE, reduced);
        return (
          <div
            key={entry.key}
            className="board-stickers tv-clue-stickers tv-rail-slot"
            data-reduced={l["data-reduced"]}
            style={{ ...l.style, "--slot": slot } as CSSProperties}
          >
            <StickerAt
              entry={entry}
              left={50}
              top={50}
              tilt={stickerTilt(entry.key)}
              counted={reduced}
            />
          </div>
        );
      })}
    </div>
  );
}
