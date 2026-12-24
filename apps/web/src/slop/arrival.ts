// What a waiting room hands to the game it became, so the room opens where the pattern stands
// (PROTOCOL.md section 12e: "a screen that learns the game's id opens it in place"). Types alone: the
// room is in every page's bundle, and Slop is not.
import type { ReactNode } from "react";

export interface Arrival {
  readonly gameId: string;
  /** The square this person picked, their first cursor. */
  readonly start: number | null;
  /** The waiting room had a look on. Its art has gone by now and has left no wall to come down. */
  readonly plain: boolean;
  /** The waiting room as it last stood, shown until the room has loaded behind it. */
  readonly still: ReactNode;
}
