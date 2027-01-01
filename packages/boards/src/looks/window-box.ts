// Window Box: a leaf in every black square, and flowers over the grid that open at the end. Then a bee comes, goes
// from one to the next and stays at the tallest.
import type {
  Colors,
  Drawing,
  Mark,
  Place,
  Strip,
  ThingChange,
} from "@crossy/protocol/boards";
import { gentle } from "../numbers";
import {
  SQUARE,
  U,
  arc,
  clamp,
  colorList,
  dice,
  ellipse,
  hangs,
  middleOf,
  path,
  pathList,
  squares,
  tenth,
} from "./geometry";
import type { Grid, Point } from "./geometry";

const { colors, c } = colorList({
  soil: ["#12332a", "#0a1c18"],
  leaf: ["#2f7d4f", "#1f5c3e"],
  lime: ["#8cbf4a", "#5e8c36"],
  stem: ["#2f7d4f", "#2c6e4b"],
  red: ["#f2583e", "#d24b33"],
  gold: ["#f9a825", "#d98f1e"],
  pink: ["#f6afc0", "#c27e95"],
  plum: ["#6e2a63", "#83508a"],
  cream: ["#fff3df", "#e3d6bf"],
  ink: ["#241708", "#1b1209"],
  wing: ["#ffffff", "#ffffff"],
  trail: ["#241708", "#e3d6bf"],
});

/** The bee is a bee in all of them. */
const BEE = {
  day: colors.day.slice(-3),
  night: colors.night.slice(-3),
};
/** The same, in other colors. */
export const WINDOW_BOX_COLORS = {
  meadow: colors,
  honey: {
    day: [
      ...["#33200f", "#8a6a12", "#d8a31a", "#77671c", "#f2a51a"],
      ...["#ffd34d", "#ffefc4", "#b3541e", "#33200f", ...BEE.day],
    ],
    night: [
      ...["#1b1209", "#5e4a12", "#a07818", "#6b5e22", "#d08c18"],
      ...["#ddb43f", "#e0d0a6", "#9c4c20", "#1b1209", ...BEE.night],
    ],
  },
  violet: {
    day: [
      ...["#1a2044", "#3c4fa0", "#8ba6e8", "#4a5fb0", "#7b4bc4"],
      ...["#f26fa0", "#ffc3d3", "#33246e", "#fff1e8", ...BEE.day],
    ],
    night: [
      ...["#0d1129", "#2b3a7e", "#6680c0", "#465aa6", "#7d58bd"],
      ...["#c95c88", "#cc98a8", "#8c7bd0", "#ddd0cb", ...BEE.night],
    ],
  },
} satisfies Readonly<Record<string, Colors>>;

// ---- In the black squares

function leaves(grid: Grid): Drawing {
  const paths = pathList();
  const [square, disc] = [paths.of(SQUARE), paths.of(ellipse([0, 0], U))];
  // Two arcs between opposite corners of a square, and the rib along them.
  const [half, round] = [59.4, 89];
  const deep = Math.sqrt(round ** 2 - half ** 2);
  const wide = (Math.asin(half / round) * 180) / Math.PI;
  const leaf = paths.of(
    path.M([-half, 0]) +
      arc([0, deep], round, round, -90 - wide, -90 + wide) +
      arc([0, -deep], round, round, 90 - wide, 90 + wide) +
      path.Z,
  );
  const rib = paths.of(path.M([-half, 0]) + path.L([33, 0]));
  const cells = [...grid.blocks].sort((a, b) => a - b);
  const lean = (cell: number): 1 | -1 =>
    ((cell % grid.cols) + Math.floor(cell / grid.cols)) % 2 === 0 ? 1 : -1;
  const lie = (of: readonly number[]): Place[] =>
    of.map((cell) => [...middleOf(grid, cell), lean(cell) === 1 ? -45 : -135]);
  const pale = cells.filter((cell) => dice(cell + 5) > 0.5);
  const dark = cells.filter((cell) => !pale.includes(cell));
  const berries = cells
    .filter((cell) => dice(cell + 77) > 0.62)
    .flatMap((cell): Place[] => {
      const [x, y] = middleOf(grid, cell);
      const way = lean(cell);
      return [
        [x - 26 * way, y - 25, 0, 0.117],
        [x + 25 * way, y + 25, 0, 0.083],
      ];
    });
  const marks: Mark[] = [
    { path: square, color: c.soil, at: squares(grid, cells) },
    { path: leaf, color: c.leaf, at: lie(dark) },
    { path: leaf, color: c.lime, at: lie(pale) },
    { path: rib, color: c.lime, line: 4.4, at: lie(dark) },
    { path: rib, color: c.leaf, line: 4.4, at: lie(pale) },
    { path: disc, color: c.red, at: berries },
  ];
  return {
    box: [0, 0, grid.cols * U, grid.rows * U],
    paths: paths.all,
    marks: marks.filter(({ at }) => at!.length > 0),
  };
}

// ---- Over the grid

interface Flower {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly kind: number;
}
const sizeOf = ({ cols }: Grid): number => clamp(cols / 10, 1, 1.5);
function flowersOf(grid: Grid): readonly Flower[] {
  const k = sizeOf(grid);
  const high = (grid.rows * 0.44 - 1.1 * k) * U;
  const count = Math.round(4 + (grid.cols - 7) * 0.45);
  const heights = [0.52, 0.86, 0.36, 0.68, 0.94, 0.42, 0.76, 0.56, 0.88];
  const reach = [0.95, 1.22, 0.78, 1.05, 1.1, 0.86, 1.2, 0.9, 1];
  return Array.from({ length: count }, (_, i) => {
    const r = reach[i % 9]! * k * 86;
    const even = ((i + 0.5) / count) * grid.cols;
    // One that stands near a column of black squares stands on it.
    const near = hangs(grid).find((col) => Math.abs(col + 0.5 - even) < 0.8);
    const x = near === undefined ? even + (dice(i) - 0.5) * 0.3 : near + 0.5;
    return {
      x: tenth(clamp(x * U, 1.15 * r, grid.cols * U - 1.15 * r)),
      // None hangs over a letter.
      y: tenth(Math.min(-heights[i % 9]! * high - 20, -1.1 * r)),
      r: tenth(r),
      kind: [0, 1, 3, 2, 1, 0, 3, 1, 2][i % 9]!,
    };
  });
}
/** Three colors to a head, and the next one has others. */
const HEADS = [
  [c.red, c.cream, c.gold],
  [c.gold, c.red, c.cream],
  [c.pink, c.plum, c.gold],
  [c.plum, c.pink, c.red],
] as const;
/** How much of the time one flower takes to open. */
const OPENS = 0.45;

function flowers(grid: Grid, all: readonly Flower[]): Drawing {
  const k = sizeOf(grid);
  const paths = pathList();
  const disc = paths.of(ellipse([0, 0], U));
  const stems = all
    .map(({ x, y }) => path.M([x, 0]) + path.L([x, y]))
    .join(" ");
  const blade = paths.of(
    `${path.M([0, 0])}${path.Q([12, -50], [62, -50])}${path.Q([56, 0], [0, 0])}${path.Z}` +
      ` ${path.M([0, 17])}${path.Q([-12, -33], [-62, -33])}${path.Q([-56, 17], [0, 17])}${path.Z}`,
  );
  const marks: Mark[] = [
    { path: paths.of(stems), color: c.stem, line: tenth(10 * k), cut: true },
    ...all.flatMap(({ x, y, r }, i): Mark[] =>
      -y * 0.42 < 50
        ? []
        : [
            {
              path: blade,
              color: i % 2 === 0 ? c.leaf : c.lime,
              at: [[x, tenth(y * 0.42), 0, r / U]],
            },
          ],
    ),
    ...all.flatMap(({ x, y, r, kind }, i): Mark[] => {
      const [a, b, d] = HEADS[i % HEADS.length]!;
      const from = all.length < 2 ? 0 : (i / (all.length - 1)) * (1 - OPENS);
      const opens = {
        when: [tenth(from * 100) / 100, tenth((from + OPENS) * 100) / 100],
        ease: "past",
      } as const;
      const at: Mark["at"] = [[x, y, 0, r / U]];
      const ring = (color: number, size: Mark["size"] & {}): Mark => ({
        path: disc,
        color,
        size,
        at,
        ...(typeof size === "number" ? {} : opens),
      });
      if (kind === 0)
        return [
          ring(a, [0.34, 1]),
          ring(b, [0.3, 0.72]),
          ring(a, [0.24, 0.48]),
          ring(d, 0.22),
        ];
      if (kind === 1)
        // Round petals, which turn as they come out from behind the middle.
        return [
          {
            at: Array.from({ length: 9 }, (_, p) => [x, y, 40 * p, r / U]),
            turn: [80, 0],
            ...opens,
            marks: [
              {
                path: disc,
                color: a,
                y: [-14, -68],
                size: [0.2, 0.3],
                ...opens,
              },
            ],
          },
          ring(a, [0.2, 0.6]),
          ring(b, [0.3, 0.42]),
          ring(d, 0.2),
        ];
      if (kind === 2) {
        // A fan, folded until it opens. Each part is a little wide, so that nothing shows between two.
        const [parts, half] = [7, 13.9];
        const part = paths.of(
          path.M([0, 0]) +
            path.L([
              -115 * Math.sin((half * Math.PI) / 180),
              -115 * Math.cos((half * Math.PI) / 180),
            ]) +
            arc([0, 0], 115, 115, -90 - half, -90 + half) +
            path.Z,
        );
        const foot: Mark["at"] = [[x, tenth(y + r * 0.35), 0, r / U]];
        const bowl = (from: number, to: number, deep: number): number =>
          paths.of(
            path.M([from, 0]) +
              arc(
                [0, 0],
                40,
                deep,
                from < to ? 180 : 0,
                from < to ? 360 : 180,
              ) +
              path.Z,
          );
        return [
          ...Array.from({ length: parts }, (_, p): Mark => ({
            path: part,
            color: p % 2 === 0 ? a : b,
            at: foot,
            turn: [
              tenth(((p - 3) * 26) / parts),
              tenth(((p - 3) * 180) / parts),
            ],
            ...opens,
          })),
          { path: bowl(-40, 40, 40), color: d, at: foot },
          { path: bowl(40, -40, 26), color: c.stem, at: foot },
        ];
      }
      // Three long petals. Two lean out from behind the third.
      const petal = paths.of(
        path.M([0, 5]) +
          path.C([-62, -35], [-42, -115], [0, -145]) +
          path.C([42, -115], [62, -35], [0, 5]) +
          path.Z,
      );
      const foot: Mark["at"] = [[x, tenth(y + r * 0.45), 0, r / U]];
      return [
        { path: petal, color: b, at: foot, turn: [-6, -46], ...opens },
        { path: petal, color: b, at: foot, turn: [6, 46], ...opens },
        { path: petal, color: a, at: foot },
        { path: disc, color: d, size: 0.2, y: -3, at: foot },
      ];
    }),
  ];
  return { box: boxOver(grid, all), paths: paths.all, marks };
}
/** From the top of the highest down to the grid. */
function boxOver(grid: Grid, all: readonly Flower[]): Drawing["box"] {
  const top = Math.ceil(Math.max(...all.map(({ y, r }) => -y + 1.25 * r)) + 10);
  return [0, -top, grid.cols * U, top];
}

// ---- The bee

function bee(grid: Grid, all: readonly Flower[]): Drawing {
  const k = sizeOf(grid) * 2.78;
  const tallest = all.reduce((a, b) => (b.y < a.y ? b : a));
  const stops: readonly Point[] = [
    [grid.cols * U + 120, -40],
    ...all
      .filter((one) => one !== tallest)
      .reverse()
      .map(({ x, y, r }): Point => [x, y - r * 0.2]),
    [tallest.x, tallest.y - tallest.r * 0.1],
  ];
  /** Where it is, `go` of the way. It bows over between two flowers. */
  const placeAt = (go: number): Point => {
    const along = (gentle(go) * 0.4 + go * 0.6) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(along));
    const s = gentle(along - i);
    const [a, b] = [stops[i]!, stops[i + 1]!];
    return [
      a[0] + (b[0] - a[0]) * s,
      a[1] + (b[1] - a[1]) * s - Math.sin(s * Math.PI) * 70,
    ];
  };
  const STEPS = 72;
  const flight = Array.from({ length: STEPS + 1 }, (_, i) =>
    placeAt(i / STEPS),
  );
  /** 1 where it looks right. At a flower it looks the way it came. */
  let way = 0;
  const faces = flight.map(([x], i) => {
    const on = x - flight[Math.max(0, i - 1)]![0];
    if (Math.abs(on) > 0.5) way = on > 0 ? 1 : 0;
    return way;
  });

  const paths = pathList();
  /** Looking left as it is drawn, or right as in a mirror, which is another set of paths. */
  const body = (way: 1 | -1, see: Mark["see"] & {}): Mark => {
    const at = (x: number, y: number): Point => [x * way * k, y * k];
    const wing = (x: number, turn: number, rx: number, ry: number): Mark => {
      const d = paths.of(ellipse([0, -ry * 0.9 * k], rx * k, ry * k));
      const [fx, fy] = at(x, -4);
      const beats = Array.from(
        { length: 51 },
        (_, i) => way * (turn + (i === 50 ? 0 : i % 2 === 0 ? 20 : -20)),
      );
      return {
        x: tenth(fx),
        y: tenth(fy),
        turn: beats,
        marks: [
          { path: d, color: c.wing, see: 0.82 },
          { path: d, color: c.ink, line: tenth(0.9 * k) },
        ],
      };
    };
    const stripes =
      path.M(at(-3.4, -8.1)) +
      path.Q(at(0.6, 0), at(-3.4, 8.1)) +
      path.L(at(1.2, 8.1)) +
      path.Q(at(5.2, 0), at(1.2, -8.1)) +
      path.Z +
      " " +
      path.M(at(5, -7.6)) +
      path.Q(at(8.6, 0), at(5, 7.6)) +
      path.Q(at(8.4, 6), at(10.2, 3.2)) +
      path.Q(at(11.8, 0), at(10.2, -3.2)) +
      path.Q(at(8.4, -6), at(5, -7.6)) +
      path.Z;
    const feelers =
      path.M(at(-10, -5)) +
      path.Q(at(-12, -10), at(-15, -10)) +
      " " +
      path.M(at(-7.6, -6.4)) +
      path.Q(at(-8, -11), at(-10.6, -12.4));
    return {
      see,
      marks: [
        wing(3, 24, 5.2, 7.4),
        wing(-2, -14, 4.6, 6.6),
        { path: paths.of(ellipse([0, 0], 12 * k, 8.4 * k)), color: c.gold },
        { path: paths.of(stripes), color: c.ink },
        { path: paths.of(ellipse(at(-8, -1.6), 1.7 * k)), color: c.ink },
        { path: paths.of(feelers), color: c.ink, line: tenth(1.1 * k) },
      ],
    };
  };
  // Behind it, a dot every so far, wherever it has just been. None waits where it rests.
  const LASTS = 0.16;
  const dots: Place[] = [];
  let last = placeAt(0);
  for (let late = 0; late < 1 - LASTS; late += 0.002) {
    const [x, y] = placeAt(late);
    if (Math.hypot(x - last[0], y - last[1]) < 9 * k) continue;
    last = [x, y];
    dots.push([tenth(x), tenth(y), 0, 1, Math.round(late * 1e3) / 1e3]);
  }
  return {
    box: boxOver(grid, all),
    paths: paths.all,
    marks: [
      {
        path: paths.of(ellipse([0, 0], 0.9 * k)),
        color: c.trail,
        at: dots,
        when: [0, LASTS],
        see: [0, 0.6, 0.5, 0.3, 0],
      },
      {
        x: flight.map(([x]) => tenth(x)),
        y: flight.map(([, y]) => tenth(y)),
        marks: [
          body(
            1,
            faces.map((way) => 1 - way),
          ),
          ...(faces.includes(1) ? [body(-1, faces)] : []),
        ],
      },
    ],
  };
}

export function windowBox(grid: Grid): Strip {
  const all = flowersOf(grid);
  const over = flowers(grid, all);
  const [, top, , high] = over.box;
  const whole: ThingChange = {
    shown: 1,
    colors,
    frame: { x: 0, y: 0, w: grid.cols, h: grid.rows },
  };
  const above: ThingChange = {
    ...whole,
    frame: { x: 0, y: top / U, w: grid.cols, h: high / U },
  };
  return {
    things: [
      { id: "leaves", drawing: leaves(grid), on: "black" },
      { id: "flowers", drawing: over, ms: 2600 },
      { id: "bee", drawing: bee(grid, all), ms: 4200 },
    ],
    boards: [
      {
        things: {
          leaves: whole,
          flowers: { ...above, alt: "Flowers in a window box, still in bud" },
        },
      },
      {
        ms: 4200,
        hold: 800,
        things: {
          flowers: { state: 1, moves: [0, 0.62], alt: "The flowers are open" },
          bee: {
            ...above,
            alt: "A bee",
            state: 1,
            when: [0, 0],
            moves: [0, 1],
          },
        },
      },
    ],
  };
}
