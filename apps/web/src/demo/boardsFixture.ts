// Dressed puzzles to look at, for the lab behind `?demo=boards` (BoardsLab.tsx) and the browser tests. The puzzles are
// our own and the strips are made here, as whoever makes a puzzle would. Nothing that people solve on reads this.
/* eslint-disable shadcn/no-raw-colors -- a maker's colors, which are theirs and no role of ours */
import { cutStrip, timed } from "@crossy/boards";
import { current, windowBox } from "@crossy/boards/looks";
import type { BoardLayer, Mark, Place, Strip } from "@crossy/protocol/boards";

export interface Solved {
  readonly cols: number;
  readonly rows: number;
  readonly blocks: ReadonlySet<number>;
  readonly letters: readonly string[];
  /** Clues by number, across and then down. Empty where nobody will read them. */
  readonly across: Readonly<Record<number, string>>;
  readonly down: Readonly<Record<number, string>>;
}

const read = (
  lines: readonly string[],
  across: Solved["across"] = {},
  down: Solved["down"] = {},
): Solved => {
  const letters = [...lines.join("")];
  return {
    cols: lines[0]!.length,
    rows: lines.length,
    blocks: new Set(letters.flatMap((one, i) => (one === "#" ? [i] : []))),
    letters,
    across,
    down,
  };
};

const FIFTEEN = read(
  [
    "VATS###HASH#WAY",
    "EXACT##ILLUMINE",
    "GENRES#SEALANTS",
    "ASSURED##BAR###",
    "###FRUIT###CANT",
    "SETFORTH###OBOE",
    "OUR#RACE###NOUN",
    "CROSSTHATBRIDGE",
    "COPA###LURE#EAT",
    "EPIC###PROTESTS",
    "RACK###SKIRT###",
    "###FIT##SLACKER",
    "STRUDELS#SCHEME",
    "IWILLNOT##TEEMS",
    "BOD#EDGY###SPAT",
  ],
  {
    1: "Vessels for dyeing",
    5: "Diner potatoes",
    9: "Path",
    12: "Precise",
    14: "Light up",
    16: "Noir and others",
    18: "They keep water out",
    19: "Sure of oneself",
    21: "Ruler's shape",
    22: "Peach or pear",
    24: "Is unable to",
    28: "Began a journey, with “on”",
    31: "Reed in the orchestra",
    32: "Belonging to us",
    33: "It starts with a gun",
    34: "Person, place or thing",
    35: "What to do once we come to it",
    40: "Barry's nightclub",
    41: "Angler's need",
    42: "Dine",
    43: "Like the Odyssey",
    44: "Marches with signs",
    46: "Place for spices",
    47: "Go around",
    48: "In good shape",
    51: "One who won't work",
    55: "Viennese pastries",
    60: "Crafty plan",
    61: "Refusal",
    62: "Is full (with)",
    63: "Physique, for short",
    64: "Daring",
    65: "Small quarrel",
  },
  {
    1: "Brightest star in Lyra",
    2: "Log splitters",
    3: "Lies in the sun, perhaps",
    4: "Back of the neck",
    5: "Not hers",
    6: "Pub order",
    7: "Thick slice",
    8: "Island dance",
    9: "Come first",
    10: "Picnic visitor",
    11: "“I do!”",
    13: "Night frights",
    15: "Radio pioneer",
    17: "Painter of dots",
    20: "Trench",
    23: "Home of the Matterhorn",
    25: "Dwellings",
    26: "Chewy sweet",
    27: "Core beliefs",
    28: "The beautiful game",
    29: "Moon of Jupiter",
    30: "Cancer or Capricorn",
    36: "As much as a bag holds",
    37: "Ankara residents",
    38: "Cooks under flames",
    39: "Take back",
    45: "Cuts into glass",
    49: "Doing nothing",
    50: "Look after",
    52: "Hold on to",
    53: "Austen's matchmaker",
    54: "Musical pause",
    55: "Bro or sis",
    56: "A pair",
    57: "Free (of)",
    58: "Yule burner",
    59: "Pig's place",
  },
);
const FIVE = read(["#CAB#", "HARES", "OVERT", "PESTO", "#ROE#"]);
/** For measuring: no words in it. */
const wordless = (side: number): Solved =>
  read(
    Array.from({ length: side }, (_, r) =>
      Array.from({ length: side }, (_, c) =>
        (r * 7 + c * 3) % 11 < 2 ? "#" : "ETAOINSHRDLU"[(r * 5 + c) % 12]!,
      ).join(""),
    ),
  );
export const GRIDS = {
  5: FIVE,
  15: FIFTEEN,
  21: wordless(21),
  /** The heaviest there is. */
  25: wordless(25),
} as const;
export type GridName = keyof typeof GRIDS;

// ---- Lanterns: the sun goes down over the squares, the lamps in the black ones are lit, and eight letters with them

/** L A N T E R N S, down the grid. */
export const SHINING = [23, 45, 73, 81, 130, 150, 200, 209] as const;
const both = (...all: readonly (readonly [day: string, night: string])[]) => ({
  day: all.map(([day]) => day),
  night: all.map(([, night]) => night),
});
const LAMP = {
  square: "M0 0 L100 0 L100 100 L0 100 Z",
  body: "M0 -27 C22 -27 34 -15 34 0 C34 15 22 27 0 27 C-22 27 -34 15 -34 0 C-34 -15 -22 -27 0 -27 Z",
  ribs: "M-31 -11 Q0 -17 31 -11 M-34 0 Q0 -4 34 0 M-31 11 Q0 9 31 11",
  caps: "M-12 -26 L12 -26 L12 -33 L-12 -33 Z M-12 26 L12 26 L12 33 L-12 33 Z",
  string: "M0 -50 L0 -33",
  tassel: "M0 33 L0 44",
} as const;

export function lanterns(grid: Solved): Strip {
  const { cols, rows, blocks, letters } = grid;
  const box = [0, 0, cols * 100, rows * 100] as const;
  const frame = { x: 0, y: 0, w: cols, h: rows };
  const corner = (cell: number): Place => [
    (cell % cols) * 100,
    Math.floor(cell / cols) * 100,
  ];
  const middle = (cell: number): Place => [
    (cell % cols) * 100 + 50,
    Math.floor(cell / cols) * 100 + 51,
  ];
  const black = [...blocks];
  const at = black.map(middle);
  /** One after another, as if somebody went round with a match. */
  const lit = black.map((cell, i): Place => {
    const [x, y] = middle(cell);
    return [
      x,
      y,
      0,
      1,
      Math.round(((i * 7) % black.length) * (600 / black.length)) / 1000,
    ];
  });
  const lamp = (from: number): Mark[] => [
    { path: 4, color: from, line: 2.4, at },
    { path: 5, color: from, line: 3, at },
    { path: 3, color: from, at },
    { path: 1, color: from + 1, at },
    { path: 2, color: from + 2, line: 2, at },
  ];
  const paths = [
    LAMP.square,
    LAMP.body,
    LAMP.ribs,
    LAMP.caps,
    LAMP.string,
    LAMP.tassel,
  ];
  const band = (row: number): number =>
    Math.min(4, Math.floor((row / rows) * 5));
  const open = letters.flatMap((one, cell) => (one === "#" ? [] : [cell]));
  const shining =
    cols === 15 ? [...SHINING] : open.filter((_, i) => i % 4 === 1);
  const line = shining.map((cell) => letters[cell]).join("");
  return {
    things: [
      {
        id: "lamps",
        drawing: {
          box,
          paths,
          marks: [{ path: 0, at: black.map(corner) }, ...lamp(1)],
        },
      },
      {
        id: "sky",
        on: "open",
        drawing: {
          box,
          paths: [LAMP.square],
          marks: [0, 1, 2, 3, 4].map((color) => ({
            path: 0,
            color,
            at: open
              .filter((cell) => band(Math.floor(cell / cols)) === color)
              .map(corner),
          })),
        },
      },
      {
        id: "light",
        over: "dark",
        drawing: {
          box,
          paths,
          marks: [
            { glow: 210, color: 3, see: [0, 0.42], ease: "gentle" as const },
            ...lamp(0).map((mark) => ({ ...mark, see: [0, 1] })),
            { glow: 34, color: 4, see: [0, 0.85] },
          ].map((mark) => ({ ...mark, when: [0, 0.4] as const, at: lit })),
        },
      },
    ],
    boards: [
      {
        things: {
          lamps: {
            shown: 1,
            frame,
            colors: both(
              ["#211b33", "#0b0816"],
              ["#4b3f63", "#2b2342"],
              ["#6d4a63", "#402a49"],
              ["#4b3354", "#271a35"],
            ),
            alt: "A paper lantern in every black square",
          },
        },
      },
      {
        ms: 2200,
        hold: 250,
        things: {
          sky: {
            shown: 1,
            way: "foot",
            frame,
            colors: both(
              ["#dccdf0", "#33305c"],
              ["#f3c8dc", "#4e3462"],
              ["#ffcbbf", "#663a55"],
              ["#ffd9b0", "#6d4640"],
              ["#ffedc4", "#67512f"],
            ),
            alt: "An evening sky",
          },
        },
      },
      {
        ms: 2600,
        dark: { to: 1, when: [0, 0.62] },
        gone: {
          cells: open.filter((cell) => !shining.includes(cell)),
          way: "top",
          when: [0, 0.62],
        },
        things: {
          light: {
            shown: 1,
            state: 1,
            frame,
            colors: both(
              ["#c9762c", "#c9762c"],
              ["#f6a63f", "#f6a63f"],
              ["#d97f2b", "#d97f2b"],
              ["#ff9d3c", "#ff9d3c"],
              ["#fff0c2", "#fff0c2"],
            ),
            when: [0.3, 0.3],
            moves: [0.3, 1],
            alt: "The lanterns are lit",
          },
        },
      },
      {
        ms: 2400,
        hold: 1400,
        lit: { cells: shining, line },
      },
    ],
  };
}

// ---- Illumine: nothing is drawn, and one word of the puzzle lights up

export function illumine({ cols, letters }: Solved): Strip {
  const word = letters.flatMap((one, cell) =>
    cell >= cols && cell < 2 * cols && cell % cols >= cols - 8 && one !== "#"
      ? [cell]
      : [],
  );
  const line = word.map((cell) => letters[cell]).join("");
  return {
    things: [],
    boards: [{}, { ms: 2200, hold: 1400, lit: { cells: word, line } }],
  };
}

// ---- Quilt: the hardest first board for whoever solves, strong colors under every letter

export function quilt({ cols, rows, letters }: Solved): Strip {
  const box = [0, 0, cols * 100, rows * 100] as const;
  const frame = { x: 0, y: 0, w: cols, h: rows };
  const open = letters.flatMap((one, cell) => (one === "#" ? [] : [cell]));
  const at = (kind: number): Place[] =>
    open
      .filter(
        (cell) => ((cell % cols) + 2 * Math.floor(cell / cols)) % 5 === kind,
      )
      .map((cell) => [(cell % cols) * 100, Math.floor(cell / cols) * 100]);
  return {
    things: [
      {
        id: "quilt",
        on: "open",
        drawing: {
          box,
          paths: [
            LAMP.square,
            "M0 100 L100 0 L100 100 Z",
            "M-40 40 L40 -40 M0 100 L100 0 M60 140 L140 60",
          ],
          marks: [
            { path: 0, color: 0, at: at(0) },
            { path: 1, color: 1, at: at(1) },
            { path: 2, color: 2, line: 22, at: at(2), in: 0 },
            { path: 0, color: 3, at: at(3) },
          ],
        },
      },
    ],
    boards: [
      {
        things: {
          quilt: {
            shown: 1,
            frame,
            colors: both(
              ["#c8102e", "#e0405a"],
              ["#1d5fd0", "#5f9bff"],
              ["#e8a200", "#ffcf4d"],
              ["#0f7a4f", "#3fc48c"],
            ),
            alt: "A patchwork quilt",
          },
        },
      },
      { ms: 1200, hold: 600, things: { quilt: { strength: 0.3 } } },
    ],
  };
}

export const LOOKS = { current, windowBox, lanterns, illumine, quilt } as const;
export type Look = keyof typeof LOOKS;

/** What the server would send: what everybody has while they solve, and what a completed game tells. */
export function dressed(
  look: Look,
  grid: Solved,
): {
  readonly art: readonly BoardLayer[] | undefined;
  readonly ending: { readonly art: readonly []; readonly strip: unknown };
} {
  const { art, ending } = cutStrip(timed(LOOKS[look](grid)));
  return { art: art ?? undefined, ending: { art: [], strip: ending } };
}
