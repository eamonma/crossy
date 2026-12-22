// A panel: one tool beside the grid. The Studio's frame places panels, sizes them, tabs them and
// saves where they are; a panel only draws. It is mounted once while the puzzle is open and is
// never moved in the page, so its scroll position, focus and half-typed text survive any layout
// change. A panel that is behind a tab stays mounted and is hidden.
import type { ComponentType } from "react";
import type { AutofillSession } from "./autofill";
import type { DefinitionSource } from "./definitions";
import type { FillPort } from "./fill";
import type { PuzzleOnline } from "./online";
import type { LayoutControls, PanelId } from "./layout";
import type {
  IgnoredWarnings,
  OwnWordsStore,
  PreferenceStore,
} from "./preferences";
import type { StudioStore } from "./store";

/** What the Studio's screens reach beside the puzzle itself. */
export interface StudioServices extends DeviceServices {
  /** Autofill for the open puzzle. */
  readonly autofill: AutofillSession;
  /** Publishing and versions of the open puzzle. */
  readonly online?: PuzzleOnline;
}

/** The ones that serve every puzzle on this device. */
export interface DeviceServices {
  /** The filler itself. A screen asks `autofill`, never this. */
  readonly fill: FillPort;
  readonly definitions: DefinitionSource;
  readonly preferences: PreferenceStore;
  readonly ownWords: OwnWordsStore;
  readonly ignored: IgnoredWarnings;
}

export interface PanelProps {
  readonly studio: StudioStore;
  readonly services: StudioServices;
  readonly layout: LayoutControls;
  /** `phone`: one tab under the grid, with no moving or sizing. */
  readonly form: "desktop" | "phone";
  /** What the frame puts at the foot of this panel (./slots). */
  readonly Foot?: ComponentType<PanelProps>;
}

/** Width and height in points. */
export type PanelSize = readonly [width: number, height: number];

export interface PanelDefinition {
  readonly id: PanelId;
  /** Ids it had before a rename. A saved layout that names one still finds it. */
  readonly was?: readonly string[];
  /** "Errors and warnings". */
  readonly title: string;
  /** The short form for a tab, such as "Stats". The title when absent. */
  readonly tab?: string;
  /** One line: what is in it. Shown where the panel is offered. */
  readonly about: string;
  /** Below this it is collapsed, not squeezed. */
  readonly minSize: PanelSize;
  /** `narrow` suits a list. `wide` suits prose or a row of squares. */
  readonly idealSize: "narrow" | "wide";
  /** The side of the grid it joins when it is added. */
  readonly side: "left" | "right";
  /** `none`: not shown on a phone. */
  readonly phone: "tab" | "none";
  readonly Component: ComponentType<PanelProps>;
}
