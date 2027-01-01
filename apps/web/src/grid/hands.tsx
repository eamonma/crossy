// The letters of a room that were written by hand, for every board drawn of it (DESIGN.md D54). The room gives them
// once, and a board that draws letters asks for them: one it finds here is drawn as it was written, and any other is in
// print. A hand that does not read is not here, so a board never has to ask.
import { createContext, useContext } from "react";

export interface SquareHand {
  /** As it came, which tells whether it has changed. */
  readonly text: string;
  /** What to fill, in the grid's units from the square's corner (parts/handPath.ts). */
  readonly path: string;
  /** Its writer's colour, or null for the board's ink. */
  readonly color: string | null;
}
export type Hands = ReadonlyMap<number, SquareHand>;

/** Outside a room, and in one where nobody has written by hand. */
export const NO_HANDS: Hands = new Map();

const HandsContext = createContext<Hands>(NO_HANDS);
export const HandsProvider = HandsContext.Provider;
export const useHands = (): Hands => useContext(HandsContext);
