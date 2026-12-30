// The slot the grid sits in. The frame gives the board a box and the open puzzle; the board fits
// itself to the box, draws, and turns gestures and keys into commands and session changes.
import type { ComponentType, ReactNode } from "react";
import type { Source } from "../../grid/source";
import type { BoardMarks, StudioStore } from "@crossy/studio-desk";
import type { StudioServices } from "./panel";

export type { BoardMarks } from "@crossy/studio-desk";

/** Where a menu was asked for, and what for. */
export interface MenuRequest {
  readonly squares: readonly number[];
  readonly x: number;
  readonly y: number;
  /** The pointer was on the square's number, which stands for its entry. */
  readonly about?: "number";
  /** A finger was held: the menu puts first what a hold means in solving. */
  readonly touch?: true;
  /** A key asked, so the first command is ready for Enter. */
  readonly byKey?: true;
}

/** Places beside the grid, over the panels there, for a replay to say why in. Each is null while
 * there is no room on that side. */
export interface BesideGrid {
  readonly main: HTMLElement | null;
  readonly list: HTMLElement | null;
}

export interface StudioBoardProps {
  readonly studio: StudioStore;
  readonly services: StudioServices;
  readonly form: "desktop" | "phone";
  /** Only part of the grid shows, with squares this large, and the cursor's entry in the middle of
   * it: a phone where clues are written. The whole grid when it is null or absent. */
  readonly strip?: number | null;
  /** Right click, a long press, or the Menu key. Nothing opens when it is absent. */
  readonly onMenu?: (request: MenuRequest) => void;
  /** Errors, warnings and letter counts, by square. */
  readonly marks?: Source<BoardMarks>;
  /** The letters autofill is trying now; empty when it is not at work. They are written straight to
   * the page, many times a second, and are never in the puzzle. */
  readonly searching?: Source<ReadonlyMap<number, string>>;
  /** Squares whose letters the command being pointed at would take out. They fade. */
  readonly losing?: Source<ReadonlySet<number>>;
  /** Drawn over the grid, corner to corner with it, and taking no presses: autofill's animation. */
  readonly over?: ReactNode;
  /** Bring the Fill panel up. The bar under the grid offers it where a run ended with fixes to try. */
  readonly onShowFill?: () => void;
  /** Where the board says what autofill is doing, when that is not under the grid: on a phone, in
   * the place under the tabs, so the grid never moves for it. Null until the page has it. */
  readonly messageIn?: HTMLElement | null;
  /** Where a replay says why. Absent on a phone, where that is under the tabs too. */
  readonly beside?: BesideGrid;
}
export type StudioBoardComponent = ComponentType<StudioBoardProps>;
