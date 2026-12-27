// What the clue surfaces (ui/Clues.tsx) know of asking: which clues are marked, and how one is held. A
// context, so the lists, the band, the bar and the phone's sheet each read it where they draw a clue.
// Null, outside a room being solved, leaves every one of them as it was.
import { createContext, useContext } from "react";
import type { Clue } from "../domain/types";
import type { ClueKey } from "./marks";
import type { Askable } from "./people";
import type { HeldClue, PressOn } from "./useCluePress";

export interface ClueMark {
  /** Whoever asked, the latest first. */
  readonly people: readonly Askable[];
  /** "Greg Olsen asked you". */
  readonly tag: string;
  /** "Greg Olsen asked you about 36 Down". */
  readonly spoken: string;
}

export interface ClueAsks {
  readonly marks: ReadonlyMap<ClueKey, ClueMark>;
  /** Whether a hold on this clue opens its menu (A4). */
  readonly opens: (clue: Clue) => boolean;
  /** What a clue's element takes to be held or right clicked. */
  readonly press: (clue: Clue, on: PressOn) => PressHandlers;
  /** Open a clue's menu, for its named action. */
  readonly open: (held: HeldClue) => void;
  /** Whether the click that has just come is the end of a hold, and no press. */
  readonly wasHeld: () => boolean;
}

export interface PressHandlers {
  readonly onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  readonly onContextMenu: (e: React.MouseEvent<HTMLElement>) => void;
}

const Context = createContext<ClueAsks | null>(null);
export const ClueAsksProvider = Context.Provider;
export const useClueAsks = (): ClueAsks | null => useContext(Context);
