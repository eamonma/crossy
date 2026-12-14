// The signed-out pages' Scene: Crosstopher's plate beside the page, as stills for now. Pure: which
// plate a page wears, how much of a phone's height it takes, and the files behind each crop. The
// renders, their exact scene.py args and the eyes=0 layers a live component will take over with are
// in public/scene/manifest.json; the recipe is docs/design/crosstopher/web/scene/.
import type { Theme } from "../themeModel";

/** The pages that wear the Scene shell. */
export const SCENE_PAGES = [
  "landing",
  "invite",
  "confirm",
  "wontOpen",
] as const;
export type ScenePage = (typeof SCENE_PAGES)[number];

/** The cell beside him: the lit gold (someone's move), or no cell at all (nowhere to go). */
export type PlateState = "on" | "gone";

/** How much of a phone's height the plate takes: less where the page has more to do. */
export type Band = "full" | "mid" | "brief";

export interface Scene {
  plate: PlateState;
  band: Band;
}

const SCENES: Record<ScenePage, Scene> = {
  landing: { plate: "on", band: "full" },
  invite: { plate: "on", band: "mid" },
  confirm: { plate: "on", band: "brief" },
  // A room that won't open: he is there, the seat beside him is not.
  wontOpen: { plate: "gone", band: "brief" },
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
