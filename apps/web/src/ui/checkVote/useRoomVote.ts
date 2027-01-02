// The check vote of a room, whole (PROTOCOL.md sections 6 and 10; D32): asking for a check, the vote while it is
// open, and how it closes. The room makes one and says where its views stand; `standing`, `marks` and `control`
// are all the rest of the room may ask of it. What gives way to a vote is decided in ui/roomPlaces.ts.
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Puzzle } from "../../domain/types";
import type { GameStore } from "../../store/gameStore";
import { emptyPlayableCount, visibleCheckMarks } from "../roomActions";
import { useCheckVote } from "./useCheckVote";
import type { CheckVoteView } from "./useCheckVote";
import { isSoloElector } from "./voteView";

/** `closing` is from the moment it is decided until its last word has left the band. */
export type VoteStanding = "none" | "open" | "closing";

/** What Check puzzle needs, wherever it is offered (the clock's door, the command menu). */
export interface CheckControl {
  /** Empty playable cells by SEQUENCED state only (R9); 0 enables the check row. */
  readonly emptyCount: number;
  /** The game's accepted checks so far, for the quiet "Checked N times" line (R10). */
  readonly checkCount: number;
  /** The confirmed check: re-derives fullness from sequenced state at the confirm tap and
   * sends only while still full (R2). Returns whether it sent; the dialog closes quietly
   * either way, because when stale the row is already disabled again with its hint. */
  readonly onCheckPuzzle: () => boolean;
  /** Solo (the only connected host/solver): the proposal auto-passes at the server, so the solo
   * client keeps the confirm dialog (there is no room to interpose). Multiplayer drops the dialog
   * for hold-to-propose (PROTOCOL.md §10 client guidance; D32; the UX spec beat 1). */
  readonly solo: boolean;
  /** A check vote is already open: a fresh proposal would be VOTE_PENDING, and a new proposal needs
   * a fresh deliberate hold (the UX spec beat 5), so the propose control rests while a vote stands. */
  readonly voteOpen: boolean;
}

export interface RoomVote {
  readonly standing: VoteStanding;
  /** The squares a check found wrong, as the board draws them now: held back while a passed vote's wash has yet
   * to reach them, so the gold never plays over red. */
  readonly marks: ReadonlySet<number>;
  readonly control: CheckControl;
  /** For the vote's own views, CheckVoteSurface and VoteBoardOverlay. */
  readonly view: CheckVoteView;
}

export function useRoomVote({
  store,
  puzzle,
}: {
  store: GameStore;
  puzzle: Pick<Puzzle, "cols" | "rows" | "blocks">;
}): RoomVote {
  const version = useSyncExternalStore(store.subscribe, store.getVersion);
  const view = useCheckVote({ store, selfUserId: store.selfUserId });

  // Sequenced letters only (R9), which is the server's own gate: one just typed leaves the control resting for
  // a beat.
  const countEmpty = useCallback(
    () =>
      emptyPlayableCount(puzzle.cols * puzzle.rows, puzzle.blocks, (cell) =>
        store.sequencedValue(cell),
      ),
    [store, puzzle],
  );
  const emptyCount = useMemo(() => {
    void version;
    return countEmpty();
  }, [countEmpty, version]);
  // Counted again at the press (R2): a friend may have emptied a square since the control was drawn. A check the
  // server still refuses is a silent no-op by design.
  const onCheckPuzzle = useCallback((): boolean => {
    if (countEmpty() > 0) return false;
    store.checkPuzzle();
    return true;
  }, [countEmpty, store]);

  const standingMarks = useMemo(() => {
    void version;
    return visibleCheckMarks(store.checkedWrongCells, store.overlay);
  }, [store, version]);
  const washedIn = view.revealedWrongCells;
  const marks = useMemo(
    () =>
      washedIn === null
        ? standingMarks
        : new Set([...standingMarks].filter((cell) => washedIn.has(cell))),
    [standingMarks, washedIn],
  );

  const open = view.vote !== null;
  return {
    standing: open ? "open" : view.active ? "closing" : "none",
    marks,
    control: {
      emptyCount,
      checkCount: store.checkCount,
      onCheckPuzzle,
      solo: isSoloElector(store.participants, store.selfUserId),
      voteOpen: open,
    },
    view,
  };
}
