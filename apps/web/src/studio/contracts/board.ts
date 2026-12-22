// The slot the grid sits in. The frame gives the board a box and the open puzzle; the board fits
// itself to the box, draws, and turns gestures and keys into commands and session changes.
import type { ComponentType } from "react";
import type { StudioServices } from "./panel";
import type { StudioStore } from "./store";

/** Where a menu was asked for. */
export interface MenuRequest {
  readonly squares: readonly number[];
  readonly x: number;
  readonly y: number;
}

export interface StudioBoardProps {
  readonly studio: StudioStore;
  readonly services: StudioServices;
  readonly form: "desktop" | "phone";
  /** Right click, a long press, or the Menu key. Nothing opens yet when it is absent. */
  readonly onMenu?: (request: MenuRequest) => void;
}
export type StudioBoardComponent = ComponentType<StudioBoardProps>;
