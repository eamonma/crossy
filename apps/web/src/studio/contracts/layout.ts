// What a panel or an action may ask of the layout. The layout is a person's, not the puzzle's.
import type { StepId } from "@crossy/studio-desk";

/** Each step is a layout, and the four share one frame. */
export type { StepId };

/** Saved layouts name panels by these: never rename one without a `was`, never reuse one. */
export type PanelId =
  | "grid"
  | "fill"
  | "todo"
  | "statistics"
  | "clues"
  | "problems"
  | "wordList"
  | "themeEntries";

/** What a phone has in front under the grid: the letter keys, or a panel. */
export type PhoneTab = PanelId | "keyboard";

export type PresetId = StepId | "allFillTools" | "allClueTools";

export interface LayoutState {
  /** A preset, or the id of a layout the person saved. */
  readonly current: string;
  /** Every panel in the layout, on screen or not. */
  readonly panels: readonly PanelId[];
  /** The layout is not as it shipped, so Reset layout has something to do. */
  readonly changed: boolean;
  readonly maximized: PanelId | null;
}

export interface LayoutControls {
  read(): LayoutState;
  subscribe(listener: () => void): () => void;
  /** Open one of the layouts. */
  select(id: string): void;
  /** Bring a panel on screen, adding it if it is not in the layout, and move focus to it, or to its
   * first field. */
  show(panel: PanelId, focus?: "field"): void;
  /** Bring a panel the layout has in front of its tabs. The focus stays where it is. */
  front(panel: PanelId): void;
  close(panel: PanelId): void;
  maximize(panel: PanelId | null): void;
  reset(): void;
  /** Open the Look step, at one of its boards where its id is given. Absent for whoever has no such step. */
  readonly openLook?: (board?: string) => void;
  /** Open the ways to take the puzzle out of the Studio. Absent where there is no open puzzle. */
  readonly openExport?: () => void;
  /** Open Puzzle settings. Absent where there is no open puzzle. */
  readonly openSettings?: () => void;
}
