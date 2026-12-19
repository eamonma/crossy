// What the endgame borrows from the live room, handed down by its entry: the room's own reaction
// hook (send, the `/` leader and its ring, the stickers), the person's five, and the people as
// drawn on the current ground.
import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import type { ReactionOption } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import type { People } from "./people";

export interface RoomBits {
  readonly reactions: UseReactions;
  readonly options: readonly ReactionOption[];
  readonly people: People;
}

export const RoomContext = createContext<RoomBits | null>(null);

export function useRoomBits(): RoomBits {
  const bits = useContext(RoomContext);
  if (bits === null) throw new Error("useRoomBits outside the endgame");
  return bits;
}

/** The solving room as it stood at a finish seen live, from LiveApp, for the handover only. */
export interface SolveHandover {
  readonly grid: ReactNode;
  readonly rail: ReactNode;
  /** The solve's clue dock, which stands in for the rail from the `ultra` width. */
  readonly dock: ReactNode;
  /** The phone's keyboard, or null where the room shows none. */
  readonly keyboard: ReactNode;
  /** Today's completion drawing (LiveApp's CompletedMosaic with the bloom), reporting when it
   * reaches its settle beat. The board draws it in place; it lifts once settled. `plain` draws it
   * in no one's colour: a quiet phone's live finish (ENDGAME.md ruling 52). */
  readonly bloom: (
    onSettled: (settled: boolean) => void,
    plain: boolean,
  ) => ReactNode;
}

/** The form the endgame takes for what the device holds (Endgame.tsx). */
export type EndgameForm = "play" | "list" | "rest" | "loading";
