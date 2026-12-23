// The signed-out pages' Scene: Crosstopher's plate beside the page. Pure: which plate a page wears,
// how much of a phone's height it takes, the stills behind each crop, and where his eyes go live
// over them. The stills and their exact scene.py args are in public/scene/manifest.json; the live
// eyes' eyes=0 plate sets are crosstopher/plates/scene-*; the recipe is
// docs/design/crosstopher/web/scene/.
import type { Theme } from "../themeModel";

/** The pages that wear the Scene shell. A room that won't open is the Lost Plinth's page
 *  (ui/arrivals/LostPlinth.tsx), not the Scene's. */
export const SCENE_PAGES = [
  "landing",
  "invite",
  "confirm",
  "crewGone",
] as const;
export type ScenePage = (typeof SCENE_PAGES)[number];

/** The cell beside him: the lit gold (someone's move), or no cell at all (nowhere to go). */
export type PlateState = "on" | "gone";

/** How much of a phone's height the plate takes: less where the page has more to do. */
export type Band = "full" | "brief";

export interface Scene {
  plate: PlateState;
  band: Band;
}

const SCENES: Record<ScenePage, Scene> = {
  landing: { plate: "on", band: "full" },
  // The invite's sign-in must stay above a phone's fold, Safari's bars and all: he takes less.
  invite: { plate: "on", band: "brief" },
  confirm: { plate: "on", band: "brief" },
  // A crew's link with nothing behind it: no seat beside him.
  crewGone: { plate: "gone", band: "brief" },
};

export function sceneFor(page: ScenePage): Scene {
  return SCENES[page];
}

/**
 * Side by side only in a landscape window from 1024px, where the left half is tall enough for him
 * at full height. A portrait tablet or a narrow window stacks as a phone does: a tall thin panel
 * would crop him, and the gold with him. The `split` and `stack` variants in styles.css are these.
 */
export const SPLIT_QUERY = "(min-width: 64rem) and (min-aspect-ratio: 5/4)";
export const STACK_QUERY = `not all and ${SPLIT_QUERY}`;

/** A mouse or trackpad: the one pointer his eyes can follow without a touch pulling them about. */
export const FINE_POINTER_QUERY = "(hover: hover) and (pointer: fine)";

/** The live component's plate sets for the Scene (crosstopher/plates/): each crop with him baked
 *  in, eyes off, so the canvas draws only his eyes. */
export type LiveSet = "scene-tall" | "scene-wide";

export interface Viewer {
  /** Side by side (SPLIT_QUERY), so the tall crop. */
  split: boolean;
  finePointer: boolean;
  reduce: boolean;
}

/**
 * Where his eyes go live over the still, and on which set; null where the still stays. Live only
 * with a mouse to follow and motion allowed: on touch, or under Reduce Motion, the live component
 * would hold his watching gaze, which the still already shows, so it is not loaded. A plate with no
 * cell beside him keeps its still: nothing for his eyes to do.
 */
export function liveSetFor(page: ScenePage, v: Viewer): LiveSet | null {
  if (sceneFor(page).plate !== "on" || !v.finePointer || v.reduce) return null;
  return v.split ? "scene-tall" : "scene-wide";
}

/** Each crop's widths, as post.py writes them. The tall crop is 4:5, the wide one 1.28:1. */
export const PLATE_WIDTHS = {
  tall: [1000, 1400, 2000],
  wide: [1024, 1536, 2048],
} as const;

type Crop = keyof typeof PLATE_WIDTHS;

const file = (crop: Crop, theme: Theme, state: PlateState, w: number) =>
  `/scene/${crop}-${theme}-${state}-${w}.webp`;

const srcset = (crop: Crop, theme: Theme, state: PlateState) =>
  PLATE_WIDTHS[crop]
    .map((w) => `${file(crop, theme, state, w)} ${w}w`)
    .join(", ");

/** The picture's sources: the tall crop beside the type, the wide one over it, a 1x fallback. */
export function plateSources(
  theme: Theme,
  state: PlateState,
): { tall: string; wide: string; src: string } {
  return {
    tall: srcset("tall", theme, state),
    wide: srcset("wide", theme, state),
    src: file("wide", theme, state, PLATE_WIDTHS.wide[0]),
  };
}

/**
 * The colour of the plate's top edge, per theme (post.py measures it): the browser's theme-color
 * while the plate runs across a phone's top, so the bar above it continues the picture.
 */
export const PLATE_TOP: Record<Theme, string> = {
  light: "#D6D0C3",
  dark: "#3C384C",
};
