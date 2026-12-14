// The clue list in the endgame room, as iOS has it (EndgameClueList.swift). A room still solving
// reaches the list from its clue surfaces; the endgame's column takes the rail's place, so the
// list stands in the room's bar and opens the solve's clue sheet. Its rows are the solve's rows,
// but not the solve's emphasis: a solved room has every word filled and shows no cursor, so
// every row stands at full strength and the word open in Story, if one is, is the current row.
// A chosen clue opens that word's Story by its clue (EndgamePlayer.openClue), never by a square.
// Pure.
import type { ClueRef } from "./wire";

/** What the sheet marks: the open word on its own axis, nothing crossing, nothing at rest. */
export interface SheetMarks {
  readonly activeAcross: number | null;
  readonly activeDown: number | null;
  readonly currentDirection: ClueRef["direction"];
}

export function sheetMarks(open: ClueRef | null): SheetMarks {
  return {
    activeAcross: open?.direction === "across" ? open.number : null,
    activeDown: open?.direction === "down" ? open.number : null,
    currentDirection: open?.direction ?? "across",
  };
}

/** A box in the viewport, in CSS pixels. */
export interface SheetFrame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** What happens to the column's frame: a measure while the sheet is open, or its close. */
export type FrameEvent =
  | { readonly kind: "measure"; readonly box: SheetFrame | null }
  | { readonly kind: "close" };

/** The column's frame through the sheet's life. Each measure while open replaces it; the close
 * keeps it, so the sheet's exit runs in the column, the open in reverse. Cleared on close, the
 * frame left the sheet in the phone's form for its whole exit: full width, from the foot, over
 * a grey scrim. A reopened sheet is measured before its first paint, so a held frame never
 * shows stale. */
export function heldFrame(
  frame: SheetFrame | null,
  event: FrameEvent,
): SheetFrame | null {
  return event.kind === "measure" ? event.box : frame;
}

/** Where the sheet rests. On a desk it stands in the column's frame, the record's space, so the
 * board stays whole beside or above it (iOS rests its sheet in the record's space for the same
 * reason). On a phone it is the solve's own sheet, rising from the foot: null. */
export function sheetFrame(
  desktop: boolean,
  column: SheetFrame | null,
): SheetFrame | null {
  return desktop ? column : null;
}
