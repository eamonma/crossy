// What the clue surfaces (ui/Clues.tsx) know of asking: which clues are marked, and the named action that
// opens a clue's menu (design/solve/ASKING.md A5, A11, A26). A context, so the lists, the band, the bar and the
// phone's sheet each read it where they draw a clue. Null, outside a room being solved, leaves every one of
// them as it was.
import { createContext, useContext } from "react";
import type { Clue } from "../domain/types";
import type { ClueKey } from "./marks";
import type { Askable } from "./people";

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
  /** Open a clue's menu beside where it is drawn. Null for somebody who has none (A4). */
  readonly open: ((clue: Clue, beside: HTMLElement) => void) | null;
  /** The reader is done with what they were asked about a clue (A26). */
  readonly dismiss: (clue: Clue) => void;
}

const Context = createContext<ClueAsks | null>(null);
export const ClueAsksProvider = Context.Provider;
export const useClueAsks = (): ClueAsks | null => useContext(Context);
