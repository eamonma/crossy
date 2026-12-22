// Places the frame keeps for parts that are made apart from it. A place nothing is put in leaves no
// trace on the page. What is in use is in editor/slots.ts.
import type { ComponentType } from "react";
import type { PanelProps } from "./panel";

export interface SavedListProps extends PanelProps {
  /** Close the list and give the keyboard back to the saved line. */
  readonly onClose: () => void;
}
export interface ClashWaysProps extends PanelProps {
  /** Open the saved line's list, from any layout. Open already, it stays. */
  readonly openSavedList: () => void;
  /** The clash is settled: put the line away. */
  readonly onSettled: () => void;
}
export interface FrameSlots {
  /** The foot of Errors and warnings, where Review ends. It stays in view under the list. */
  readonly ReviewFoot?: ComponentType<PanelProps>;
  /**
   * A list the saved line under the title opens and closes. It stands where the list beside the grid
   * is, so the grid is neither moved nor covered; on a phone, where the tab in front is. It has the
   * whole of that room and brings its own heading. Escape, a step and a tab close it. The saved line stays for as long as it is
   * open, whether or not the puzzle can be edited meanwhile.
   */
  readonly SavedList?: ComponentType<SavedListProps>;
  /** What can be done about a clash, beside the line that says another device changed the puzzle. */
  readonly ClashWays?: ComponentType<ClashWaysProps>;
}
