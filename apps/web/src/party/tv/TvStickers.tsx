// The room's reactions on the party TV. A seat receives `reaction` like a member (PROTOCOL.md
// §12b), and the TV draws each one as the phone draws it: the same sticker (ReactionStickers) from
// the same model (ReactionModel), on the square it names, over whichever board stands, live,
// finished or screening. Staged for a sofa (tvReactions.ts): larger, standing longer, one sticker
// per person and emoji that moves to their newest square, and a cap on how many stand at once.
// It sits under a lifted word, so the moment the TV is staging stays on top.
//
// The TV only listens. Its model's send goes nowhere, and nothing here calls it: a seat's `react`
// would be dropped at the gate anyway (§12b).
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import type { Puzzle } from "../../domain/types";
import { ReactionModel } from "../../reactions/reactionModel";
import type {
  ReactionBurst,
  ReactionEntry,
} from "../../reactions/reactionModel";
import { ReactionStickers } from "../../reactions/ReactionStickers";
import type { GameStore } from "../../store/gameStore";
import {
  TV_REACTION_DECAY_MS,
  TV_STICKER_SCALE,
  tvReactionCap,
} from "./tvReactions";

const SENDS_NOTHING = (): void => {};
const NO_SELF = (): null => null;

/** What stands on the TV: the stickers, and the fountains a finish spam raises (PROTOCOL.md §9). */
export interface TvReactions {
  readonly entries: readonly ReactionEntry[];
  readonly bursts: readonly ReactionBurst[];
}

/** The stickers standing on the TV, fed by the store's reaction notices. */
export function useTvReactions(
  store: GameStore,
  puzzle: Pick<Puzzle, "cols" | "rows" | "blocks">,
): TvReactions {
  const cap = tvReactionCap(puzzle);
  const model = useMemo(
    () =>
      new ReactionModel({
        send: SENDS_NOTHING,
        selfUserId: NO_SELF,
        decayMs: TV_REACTION_DECAY_MS,
        coalesce: "emoji",
        cap,
      }),
    // A new store is a new room: its stickers start empty.
    [store, cap],
  );
  useEffect(() => () => model.dispose(), [model]);
  useEffect(
    () => store.subscribeReaction((r) => model.receive(r)),
    [store, model],
  );
  const version = useSyncExternalStore(
    model.subscribe,
    model.getVersion,
    model.getVersion,
  );
  return useMemo(() => {
    void version;
    return { entries: model.entries, bursts: model.bursts };
  }, [model, version]);
}

export function TvStickers({
  puzzle,
  reactions,
  reduced,
}: {
  puzzle: Pick<Puzzle, "cols" | "rows" | "blocks">;
  reactions: TvReactions;
  reduced: boolean;
}) {
  return (
    <div
      className="tv-stickers"
      data-reduced={reduced || undefined}
      style={
        {
          // The CSS fade and the model's clock are one number.
          "--sticker-life": `${TV_REACTION_DECAY_MS}ms`,
          "--sticker-scale": TV_STICKER_SCALE,
        } as CSSProperties
      }
      aria-hidden
    >
      <ReactionStickers
        cols={puzzle.cols}
        rows={puzzle.rows}
        blocks={puzzle.blocks}
        reactions={reactions.entries}
        bursts={reactions.bursts}
        reduced={reduced}
      />
    </div>
  );
}
