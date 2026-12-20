// The seven candidate themes, plus Studio and Crossy pink as references, as data the prototype
// page paints and the floor runner measures. Every value is authored in OKLCH and cut to sRGB hex
// (chroma clamped to the gamut, L and H held). A theme changes the paper only: grounds, surfaces,
// the board's squares, blocks, lattice, numbers, check coat and pencil, the word and crossing
// tints, and the room-card silhouette. Ink, gold, the functional hues, the roster and Crosstopher
// are untouched (vectors/themes/README.md). Prototype only: nothing here ships.
import { hexOf, mixOklab } from "./color";

export type Mode = "light" | "dark";

/** One mode of one theme, in the web's own steps. */
export interface Paper {
  /** Sand's steps. Light: 2 is the canvas, 25 the card, 1 the board's paper by default.
   *  Dark: 1 is the canvas, 2 the card. 6 is the hairline, 7 the dark lattice, 11 muted text. */
  sand: Record<
    "1" | "2" | "3" | "4" | "6" | "7" | "8" | "9" | "10" | "11" | "25",
    string
  >;
  feature: string;
  square: string;
  block: string;
  /** The lattice. Light defaults to sand-6 and dark to sand-7, as the web's tokens do. */
  grid?: string;
  word: string;
  crossing: string;
  check: string;
  pencil: string;
  silhouette: { open: string; block: string; line: string };
  /** Native's own steps where it parts from the web (hairline, the quiet number). */
  native: { hairline: string; muted: string; number: string; pencil?: string };
}

export interface Candidate {
  id: string;
  name: string;
  day: string;
  night: string;
  /** One line on the point of view. */
  idea: string;
  reference?: boolean;
  /** Night only: day paints Studio. */
  nightOnly?: boolean;
  light: Paper;
  dark: Paper;
  /** Extra CSS for the prototype only (the high-contrast lattice weight and number size). */
  css?: string;
}

const o = hexOf;

// Studio's ink and the gold lamp, which no theme moves: the pencil is the ink thinned toward
// the square (60% ink by day, 55% by night), as the web's own pencil is.
const INK = { light: "#21201c", dark: "#e8ebf1" };
const pencilOn = (mode: Mode, square: string): string =>
  mixOklab(INK[mode], square, mode === "light" ? 0.4 : 0.45);

/** A light ramp on one hue: Studio's lightness steps, the chroma `c` scaled per step. */
function lightRamp(
  H: number,
  c: number,
  over: Partial<Record<keyof Paper["sand"], [number, number]>> = {},
): Paper["sand"] {
  const base: Record<keyof Paper["sand"], [number, number]> = {
    "1": [0.982, c * 0.5],
    "2": [0.958, c],
    "3": [0.935, c * 1.15],
    "4": [0.912, c * 1.3],
    "6": [0.868, c * 1.45],
    "7": [0.835, c * 1.55],
    "8": [0.78, c * 1.6],
    "9": [0.63, c * 1.7],
    "10": [0.592, c * 1.7],
    "11": [0.48, c * 1.5],
    "25": [0.992, c * 0.2],
    ...over,
  };
  return Object.fromEntries(
    Object.entries(base).map(([k, [L, C]]) => [k, o(L, C, H)]),
  ) as Paper["sand"];
}

/** A dark ramp on one hue: Moonlight's lightness steps, the chroma `c` scaled per step. */
function darkRamp(
  H: number,
  c: number,
  over: Partial<Record<keyof Paper["sand"], [number, number]>> = {},
): Paper["sand"] {
  const base: Record<keyof Paper["sand"], [number, number]> = {
    "1": [0.185, c],
    "2": [0.218, c * 1.04],
    "3": [0.258, c * 1.06],
    "4": [0.292, c * 1.08],
    "6": [0.352, c * 1.06],
    "7": [0.425, c * 1.04],
    "8": [0.49, c],
    "9": [0.536, c * 0.95],
    "10": [0.582, c * 0.9],
    "11": [0.727, c * 0.75],
    "25": [0.218, c * 1.04],
    ...over,
  };
  return Object.fromEntries(
    Object.entries(base).map(([k, [L, C]]) => [k, o(L, C, H)]),
  ) as Paper["sand"];
}

// ---- references, the shipped looks, copied from vectors/themes/themes.json and TOKENS.md

const studio: Candidate = {
  id: "studio",
  name: "Studio",
  day: "Bone porcelain",
  night: "Moonlight",
  idea: "The default look. Every Kept floor measures against it.",
  reference: true,
  light: {
    sand: {
      "1": "#fdfdfc",
      "2": "#f9f9f8",
      "3": "#f1f0ef",
      "4": "#e9e8e6",
      "6": "#dad9d6",
      "7": "#cfceca",
      "8": "#bcbbb5",
      "9": "#8d8d86",
      "10": "#82827c",
      "11": "#63635e",
      "25": "#ffffff",
    },
    feature: "#fbfaf4",
    square: "#fdfdfc",
    block: "#21201c",
    word: "#e6f4fe",
    crossing: "#fff7c2",
    check: "#ffdbdc",
    pencil: "#797876",
    silhouette: { open: "#fdfdfc", block: "#21201c", line: "#dad9d6" },
    native: {
      hairline: "#d9d6cd",
      muted: "#8b877d",
      number: "#8b877d",
      pencil: "#777674",
    },
  },
  dark: {
    sand: {
      "1": "#0e1017",
      "2": "#14171e",
      "3": "#1d222a",
      "4": "#252a32",
      "6": "#353a43",
      "7": "#474d59",
      "8": "#5b606a",
      "9": "#686d77",
      "10": "#757b85",
      "11": "#9fa6b3",
      "25": "#14171e",
    },
    feature: "#1a1915",
    square: "#303640",
    block: "#040408",
    word: "#3a475a",
    crossing: "#313b4a",
    check: "#67333a",
    pencil: "#959aa1",
    silhouette: { open: "#9da5b3", block: "#0a0910", line: "#878e9a" },
    native: { hairline: "#21252d", muted: "#70757e", number: "#9fa6b3" },
  },
};

const pink: Candidate = {
  id: "pink",
  name: "Crossy pink",
  day: "Rose plaster",
  night: "A pink night by moonlight",
  idea: "Shipped. Panton's warm pinks thinned to a ground; a berry dark by night.",
  reference: true,
  light: {
    sand: {
      "1": "#fef7f8",
      "2": "#ffeeef",
      "3": "#ffe8ea",
      "4": "#fbdee0",
      "6": "#efcccf",
      "7": "#e5c0c3",
      "8": "#d3acaf",
      "9": "#a57d81",
      "10": "#997175",
      "11": "#745457",
      "25": "#fffcfc",
    },
    feature: "#fef7f8",
    square: "#fef7f8",
    block: "#21201c",
    word: "#e6f4fe",
    crossing: "#fff7c2",
    check: "#ffdbdc",
    pencil: "#797876",
    silhouette: { open: "#fef7f8", block: "#21201c", line: "#efcccf" },
    native: {
      hairline: "#efcccf",
      muted: "#997175",
      number: "#997175",
      pencil: "#777472",
    },
  },
  dark: {
    sand: {
      "1": "#210c16",
      "2": "#29121e",
      "3": "#341b27",
      "4": "#3e2330",
      "6": "#4f323f",
      "7": "#634553",
      "8": "#765865",
      "9": "#826572",
      "10": "#8f727f",
      "11": "#b99fab",
      "25": "#29121e",
    },
    feature: "#341b27",
    square: "#472e3a",
    block: "#0a0306",
    word: "#4f425f",
    crossing: "#433750",
    check: "#67333a",
    pencil: "#959aa1",
    silhouette: { open: "#b399a4", block: "#080305", line: "#9b858f" },
    native: {
      hairline: "#381f2b",
      muted: "#8f727f",
      number: "#b99fab",
      pencil: "#a0969f",
    },
  },
};

// ---- the candidates

/** Build a mode from a ramp and the board's own values, filling the rest the way pink does. */
function paper(
  mode: Mode,
  sand: Paper["sand"],
  board: {
    square: string;
    block: string;
    word: string;
    crossing: string;
    check?: string;
    grid?: string;
    feature?: string;
    silhouette?: Paper["silhouette"];
    native?: Partial<Paper["native"]>;
  },
): Paper {
  const light = mode === "light";
  return {
    sand,
    feature: board.feature ?? (light ? sand["1"] : sand["3"]),
    square: board.square,
    block: board.block,
    ...(board.grid !== undefined ? { grid: board.grid } : {}),
    word: board.word,
    crossing: board.crossing,
    check: board.check ?? (light ? "#ffdbdc" : "#67333a"),
    pencil: pencilOn(mode, board.square),
    silhouette:
      board.silhouette ??
      (light
        ? { open: board.square, block: board.block, line: sand["6"] }
        : { open: "#9da5b3", block: "#0a0910", line: "#878e9a" }),
    native: {
      hairline: light ? sand["6"] : sand["3"],
      muted: sand["10"],
      number: light ? sand["10"] : sand["11"],
      ...board.native,
    },
  };
}

// 1. Newsprint. H 92, the yellow-grey of pulp paper; blocks in press black, darker than the ink.
const NEWS = 92;
const newsLight = lightRamp(NEWS, 0.011, {
  "2": [0.95, 0.012],
  "3": [0.935, 0.012],
  "4": [0.895, 0.014],
  "6": [0.85, 0.015],
  "7": [0.815, 0.016],
  "25": [0.976, 0.006],
  "11": [0.47, 0.012],
});
const newsDark = darkRamp(NEWS, 0.007, { "11": [0.735, 0.01] });
const newsprint: Candidate = {
  id: "newsprint",
  name: "Newsprint",
  day: "The morning edition: pulp-grey stock, blocks in dense press black",
  night: "The press room: warm charcoal, the proofs pinned up in off-white",
  idea: "The crossword's own medium. Grey paper, black ink, nothing else; the gold lamp is the only colour that is not a person.",
  light: paper("light", newsLight, {
    square: o(0.99, 0.005, NEWS),
    block: o(0.165, 0.004, NEWS),
    word: "#e6f4fe",
    crossing: "#fff7c2",
  }),
  dark: paper("dark", newsDark, {
    square: o(0.33, 0.003, NEWS),
    block: o(0.12, 0.003, NEWS),
    word: o(0.44, 0.012, NEWS),
    crossing: o(0.385, 0.009, NEWS),
    silhouette: {
      open: o(0.86, 0.014, NEWS),
      block: o(0.13, 0.003, NEWS),
      line: o(0.72, 0.012, NEWS),
    },
  }),
};

// 2. Library. Day sage (H 140); night a deep bottle green (H 165), green glass over a lamp.
const SAGE = 140;
const BOTTLE = 165;
const libLight = lightRamp(SAGE, 0.02, {
  "11": [0.47, 0.028],
  "25": [0.99, 0.005],
});
const libDark = darkRamp(BOTTLE, 0.036, { "11": [0.74, 0.03] });
const library: Candidate = {
  id: "library",
  name: "Library",
  day: "The reading room: pale sage walls, a page that is barely green",
  night: "Under the green shade: deep bottle green, the gold lamp on the desk",
  idea: "Quiet hours. The banker's lamp is the whole story: green glass, and gold light under it.",
  light: paper("light", libLight, {
    square: o(0.989, 0.007, SAGE),
    block: o(0.2, 0.018, BOTTLE),
    word: "#e6f4fe",
    crossing: "#fff7c2",
  }),
  dark: paper("dark", libDark, {
    square: o(0.328, 0.04, BOTTLE),
    block: o(0.115, 0.018, BOTTLE),
    word: o(0.405, 0.05, 185),
    crossing: o(0.37, 0.045, 185),
    silhouette: {
      open: o(0.76, 0.035, BOTTLE),
      block: o(0.115, 0.018, BOTTLE),
      line: o(0.66, 0.03, BOTTLE),
    },
  }),
};

// 3. Mono. Chroma zero everywhere; the gold lamp and the people are the only colour.
const monoLight = lightRamp(0, 0, { "2": [0.968, 0], "25": [1, 0] });
const monoDark = darkRamp(0, 0);
const mono: Candidate = {
  id: "mono",
  name: "Mono",
  day: "Gallery wall: true white, no warmth at all",
  night: "Graphite: neutral greys, no blue in the dark",
  idea: "The neutral control. Zero chroma so every person's colour reads at full strength.",
  light: paper("light", monoLight, {
    square: o(0.995, 0, 0),
    block: o(0.2, 0, 0),
    word: "#e6f4fe",
    crossing: "#fff7c2",
  }),
  dark: paper("dark", monoDark, {
    square: o(0.33, 0, 0),
    block: o(0.11, 0, 0),
    word: o(0.44, 0, 0),
    crossing: o(0.385, 0, 0),
    silhouette: {
      open: o(0.76, 0, 0),
      block: o(0.13, 0, 0),
      line: o(0.66, 0, 0),
    },
  }),
};

// 4. Blueprint. Day cyan vellum (H 222) with Prussian-blue blocks; night Prussian (H 255) with a
// pale lattice, the drawing's lines lifted toward the paper's white.
const VELLUM = 222;
const PRUSSIAN = 255;
const blueLight = lightRamp(VELLUM, 0.022, {
  "6": [0.862, 0.034],
  "7": [0.83, 0.036],
  "11": [0.48, 0.04],
  "25": [0.992, 0.005],
});
const blueDark = darkRamp(PRUSSIAN, 0.046, {
  "6": [0.36, 0.045],
  "7": [0.47, 0.04],
  "11": [0.75, 0.035],
});
const blueprint: Candidate = {
  id: "blueprint",
  name: "Blueprint",
  day: "Drafting vellum: pale cyan paper, blocks inked in Prussian blue",
  night: "Prussian: the sheet itself, deep blue with a pale lattice",
  idea: "The puzzle as a drawing. The lattice is the hero, in blue by day and in chalk-pale lines by night.",
  light: paper("light", blueLight, {
    square: o(0.98, 0.011, VELLUM),
    block: o(0.27, 0.06, PRUSSIAN),
    word: o(0.935, 0.035, 250),
    crossing: "#fff7c2",
    silhouette: {
      open: o(0.98, 0.011, VELLUM),
      block: o(0.27, 0.06, PRUSSIAN),
      line: o(0.862, 0.034, VELLUM),
    },
  }),
  dark: paper("dark", blueDark, {
    square: o(0.33, 0.047, PRUSSIAN),
    block: o(0.13, 0.035, PRUSSIAN),
    word: o(0.41, 0.06, 245),
    crossing: o(0.37, 0.05, 240),
    silhouette: {
      open: o(0.82, 0.03, 225),
      block: o(0.14, 0.035, PRUSSIAN),
      line: o(0.7, 0.03, 225),
    },
  }),
};

// 5. Travertine. Day warm stone (H 72), umber blocks; night honed basalt, a near-neutral grey with
// a breath of green, the travertine kept as the inlay on the room cards.
const STONE = 72;
const BASALT = 200;
const travLight = lightRamp(STONE, 0.02, {
  "3": [0.939, 0.023],
  "11": [0.475, 0.03],
  "25": [0.99, 0.006],
});
const travDark = darkRamp(BASALT, 0.008, { "11": [0.735, 0.01] });
const travertine: Candidate = {
  id: "travertine",
  name: "Travertine",
  day: "Terrazzo: warm stone, a cream page, blocks in umber",
  night:
    "Honed basalt: cool grey stone, the travertine set in as the room cards' inlay",
  idea: "Architecture rather than paper. A Roman floor by day, polished basalt by night.",
  light: paper("light", travLight, {
    square: o(0.99, 0.007, STONE),
    block: o(0.215, 0.014, 50),
    word: "#e6f4fe",
    crossing: "#fff7c2",
  }),
  dark: paper("dark", travDark, {
    square: o(0.33, 0.009, BASALT),
    block: o(0.115, 0.005, BASALT),
    word: o(0.44, 0.018, BASALT),
    crossing: o(0.385, 0.014, BASALT),
    silhouette: {
      open: o(0.8, 0.028, STONE),
      block: o(0.12, 0.006, BASALT),
      line: o(0.69, 0.024, STONE),
    },
  }),
};

// 6. Dusk. Night only: a warm dark (H 55) with no blue in the paper, for solving in bed.
const EMBER = 55;
const duskDark = darkRamp(EMBER, 0.022, { "11": [0.735, 0.03] });
const dusk: Candidate = {
  id: "dusk",
  name: "Dusk",
  day: "No day of its own: Studio by day",
  night: "Bedside lamp: warm umber dark, nothing blue left in the paper",
  idea: "For the last puzzle before sleep. The room is lamplight on wood; the moonlight word becomes an olive step.",
  nightOnly: true,
  light: { ...studio.light },
  dark: paper("dark", duskDark, {
    square: o(0.32, 0.022, EMBER),
    block: o(0.11, 0.01, EMBER),
    word: o(0.4, 0.034, 105),
    crossing: o(0.36, 0.028, 105),
    silhouette: {
      open: o(0.77, 0.035, 70),
      block: o(0.115, 0.01, EMBER),
      line: o(0.67, 0.03, 70),
    },
  }),
};

// 7. High contrast. Pure white and pure black, a black lattice twice as heavy, larger numbers.
const contrastTheme: Candidate = {
  id: "contrast",
  name: "High contrast",
  day: "Proof: pure white paper, black blocks, a black lattice",
  night: "Negative: pure black, white lattice, grey blocks",
  idea: "For eyes that need it. It breaks the lattice floor on purpose: a hard line is the point.",
  light: {
    sand: {
      "1": "#ffffff",
      "2": "#ffffff",
      "3": "#f0f0f0",
      "4": "#e4e4e4",
      "6": "#8a8a8a",
      "7": "#7a7a7a",
      "8": "#6a6a6a",
      "9": "#5a5a5a",
      "10": "#505050",
      "11": "#3d3d3d",
      "25": "#ffffff",
    },
    feature: "#ffffff",
    square: "#ffffff",
    block: "#000000",
    grid: "#000000",
    word: "#cfe6ff",
    crossing: "#fff09a",
    check: "#ffc9cb",
    pencil: "#686868",
    silhouette: { open: "#ffffff", block: "#000000", line: "#000000" },
    native: {
      hairline: "#8a8a8a",
      muted: "#505050",
      number: "#000000",
      pencil: "#686868",
    },
  },
  dark: {
    sand: {
      "1": "#000000",
      "2": "#0b0b0b",
      "3": "#1c1c1c",
      "4": "#2a2a2a",
      "6": "#7a7a7a",
      "7": "#ffffff",
      "8": "#9a9a9a",
      "9": "#a8a8a8",
      "10": "#b4b4b4",
      "11": "#d0d0d0",
      "25": "#0b0b0b",
    },
    feature: "#1c1c1c",
    square: "#000000",
    block: "#3a3a3a",
    grid: "#ffffff",
    word: "#1d3a66",
    crossing: "#2a2f45",
    check: "#7a2a33",
    pencil: "#a9abae",
    silhouette: { open: "#ffffff", block: "#000000", line: "#808080" },
    native: {
      hairline: "#3a3a3a",
      muted: "#b4b4b4",
      number: "#ffffff",
      pencil: "#a9abae",
    },
  },
  css: `
    [data-proto-theme="contrast"] svg rect[stroke="var(--stroke)"] { stroke-width: 1.4px; }
    [data-proto-theme="contrast"] svg text[fill="var(--clue-number)"] { font-size: 12.5px; font-weight: 800; }
    [data-proto-theme="contrast"] svg text[fill="var(--letter)"] { font-weight: 600; }
  `,
};

export const REFERENCES: readonly Candidate[] = [studio, pink];
export const CANDIDATES: readonly Candidate[] = [
  newsprint,
  library,
  mono,
  blueprint,
  travertine,
  dusk,
  contrastTheme,
];
export const ALL: readonly Candidate[] = [...REFERENCES, ...CANDIDATES];

// ---- what each client reads

/** The lattice as the web paints it. */
export const gridOf = (mode: Mode, p: Paper): string =>
  p.grid ?? (mode === "light" ? p.sand["6"] : p.sand["7"]);

/** The vector's web block for one mode (vectors/themes/themes.json's shape). */
export function webBlock(mode: Mode, p: Paper) {
  const light = mode === "light";
  return {
    ground: {
      canvas: light ? p.sand["2"] : p.sand["1"],
      card: light ? p.sand["25"] : p.sand["2"],
      hairline: p.sand["6"],
      muted: p.sand["11"],
      fill: p.sand["3"],
      feature: p.feature,
    },
    board: {
      square: p.square,
      block: p.block,
      grid: gridOf(mode, p),
      number: p.sand["11"],
      check: p.check,
      pencil: p.pencil,
    },
    tints: { word: p.word, crossing: p.crossing },
    silhouette: p.silhouette,
  };
}

/** The vector's native block for one mode: the web's values where native has no step of its own. */
export function nativeBlock(mode: Mode, p: Paper) {
  const w = webBlock(mode, p);
  return {
    ground: {
      canvas: w.ground.canvas,
      card: w.ground.card,
      hairline: p.native.hairline,
      muted: p.native.muted,
    },
    board: {
      square: w.board.square,
      block: w.board.block,
      grid: w.board.grid,
      number: p.native.number,
      check: w.board.check,
      pencil: p.native.pencil ?? w.board.pencil,
    },
    silhouette: w.silhouette,
  };
}

/** The custom properties one mode re-points on the web. */
export function webVars(mode: Mode, p: Paper): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.sand)) vars[`--color-sand-${k}`] = v;
  vars["--color-panel-feature"] = p.feature;
  vars["--color-amber-3"] = p.crossing;
  vars["--cell-default"] = p.square;
  vars["--cell-block"] = p.block;
  vars["--cell-word"] = p.word;
  vars["--cell-wrong"] = p.check;
  vars["--letter-pencil"] = p.pencil;
  vars["--stroke"] = gridOf(mode, p);
  vars["--clue-number"] = p.sand["11"];
  vars["--silhouette-open"] = p.silhouette.open;
  vars["--silhouette-block"] = p.silhouette.block;
  vars["--silhouette-line"] = p.silhouette.line;
  return vars;
}

/** The stylesheet that paints every theme, keyed on data-proto-theme beside data-theme. */
export function themeCss(): string {
  const block = (sel: string, vars: Record<string, string>) =>
    `${sel} {\n${Object.entries(vars)
      .map(([k, v]) => `  ${k}: ${v};`)
      .join("\n")}\n}`;
  return ALL.flatMap((t) => [
    block(
      `:root[data-proto-theme="${t.id}"]:not([data-theme="dark"])`,
      webVars("light", t.light),
    ),
    block(
      `:root[data-proto-theme="${t.id}"][data-theme="dark"]`,
      webVars("dark", t.dark),
    ),
    t.css ?? "",
  ]).join("\n");
}
