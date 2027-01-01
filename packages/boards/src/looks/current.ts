// Current: a river in the black squares, its stripes along the banks. At the end it leaves them, and the flood
// runs over the grid in stripes of its own.
import type { Colors, Drawing, Mark, Strip } from "@crossy/protocol/boards";
import { colorList, edgeOf, farthest, U } from "./geometry";
import type { Grid } from "./geometry";

const { colors, c } = colorList({
  deep: ["#0b3b4a", "#0a2a3a"],
  water: ["#14657a", "#0f4b60"],
  shallow: ["#2c93a3", "#1f7480"],
  sand: ["#f4e7cf", "#d9c9a5"],
  clay: ["#f08a3c", "#c9662a"],
  honey: ["#f7c65b", "#e0a63c"],
  foam: ["#d8efea", "#123744"],
  mist: ["#a9dcd8", "#164b57"],
  pool: ["#7cc5cc", "#1a5f68"],
  silt: ["#f8eacb", "#4f4631"],
  dusk: ["#f9c48b", "#6e3f22"],
  reed: ["#bfe3d4", "#1b4450"],
});
/** The same twelve, in other colors. */
export const CURRENT_COLORS = {
  water: colors,
  honey: {
    day: [
      ...["#4f240b", "#94460f", "#d97a12", "#fff1d2", "#f4a81c", "#ffd65a"],
      ...["#fff3d0", "#ffe09a", "#ffcb62", "#fff6e3", "#fbb96b", "#ffe8b8"],
    ],
    night: [
      ...["#2c1408", "#5e2c0b", "#a65a0e", "#e5cfa2", "#c98412", "#e6b740"],
      ...["#3a2a17", "#50371a", "#6b4714", "#40382b", "#6e3c17", "#4a3519"],
    ],
  },
  red: {
    day: [
      ...["#430e28", "#8c1d3f", "#d93a4b", "#fbe3d6", "#f27c6b", "#f9b7a1"],
      ...["#fde6e0", "#fbc7be", "#f5a3a3", "#fff0e4", "#f7b58f", "#f9d5c7"],
    ],
    night: [
      ...["#260817", "#5c1630", "#9e2b3c", "#e3c6b7", "#b9503f", "#d98b74"],
      ...["#36202a", "#4e2432", "#6c2b3a", "#45322f", "#6b3b2a", "#43262c"],
    ],
  },
} satisfies Readonly<Record<string, Colors>>;
const BANKS = ["deep", "water", "shallow", "sand", "clay", "honey"] as const;
const FLOOD = ["foam", "mist", "pool", "silt", "dusk", "reed"] as const;
/** How wide a stripe is in the river, and in the flood. */
const [NARROW, WIDE] = [15, 42];
/** From the bank to the middle of a pool three squares wide, and back through the colors. */
const DEEP = 9;

export function current(grid: Grid): Strip {
  const far = farthest(grid) + 3 * WIDE;
  // A line along the edge, ever wider. What is in the river lies over its other half.
  const flood = Array.from({ length: Math.ceil(far / WIDE) }, (_, k): Mark => ({
    path: 0,
    color: c[FLOOD[k % FLOOD.length]!],
    line: [0 - 2 * k * WIDE, Math.round(2 * (far - k * WIDE))],
    ease: "gentle",
  }));
  const banks = Array.from({ length: DEEP }, (_, i) => DEEP - 1 - i).map(
    (k): Mark => ({
      path: 0,
      in: 0,
      color: c[BANKS[k < BANKS.length ? k : DEEP + 1 - k]!],
      line: 2 * NARROW * (k + 1),
    }),
  );
  const drawing: Drawing = {
    box: [0, 0, grid.cols * U, grid.rows * U],
    paths: [edgeOf(grid, 94)],
    marks: [...flood, { path: 0, color: c.water }, ...banks],
  };
  return {
    things: [{ id: "river", drawing, ms: 4600 }],
    boards: [
      {
        things: {
          river: {
            shown: 1,
            colors,
            frame: { x: 0, y: 0, w: grid.cols, h: grid.rows },
          },
        },
      },
      { things: { river: { state: 1 } }, hold: 800 },
    ],
  };
}
