// A scene as SVG text, for stills. A player draws on the board it has; this draws the whole of one, in the colors of
// Crossy's own day and night.
import type {
  Face,
  PaintedDark,
  PaintedLetter,
  PaintedProp,
  PaintedSquare,
  Pose,
  Scene,
} from "./scene";

export type Light = "day" | "night";
const COLORS: Readonly<
  Record<
    Light,
    Readonly<
      Record<"cell" | "letter" | "line" | "block" | "soft" | "page", string>
    >
  >
> = {
  day: {
    cell: "#fffefb",
    letter: "#1c1a17",
    line: "#d5d0c4",
    block: "#21201c",
    soft: "#8a857a",
    page: "#f3f1ea",
  },
  night: {
    cell: "#2e323c",
    letter: "#f1eee6",
    line: "#454a56",
    block: "#09090c",
    soft: "#8a857a",
    page: "#121116",
  },
};
const LETTERS = `font-family="Schibsted Grotesk" font-weight="500"`;
const FACE: Readonly<Record<Face, string>> = {
  serif: `font-family="Newsreader" font-weight="500"`,
  tall: `font-family="Anton"`,
  typed: `font-family="Geist Mono" font-weight="500"`,
  heavy: `font-family="Bowlby One"`,
  italic: `font-family="Newsreader" font-weight="500" font-style="italic"`,
  plain: `font-family="Schibsted Grotesk" font-weight="600"`,
};

const n = (value: number): string => String(Math.round(value * 1e4) / 1e4 || 0);
const moved = ({ x, y, turn, size }: Pose): string =>
  `transform="translate(${n(x)} ${n(y)}) rotate(${n(turn)}) scale(${n(size)})"`;
const seen = (see: number): string => (see < 1 ? ` opacity="${n(see)}"` : "");

const letterSvg = (
  { at, see, letter, ink, paper }: PaintedLetter,
  light: Light,
): string => {
  const scrap =
    paper === null
      ? ""
      : `<path d="M${paper.corners.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z" fill="${paper.color}" stroke="#000" stroke-opacity="0.25" stroke-width="0.02"/>`;
  return `<g ${moved(at)}${seen(see)}>${scrap}<text y="0.24" text-anchor="middle" font-size="0.66" ${paper === null ? LETTERS : FACE[paper.face]} fill="${ink[light] ?? COLORS[light].letter}">${letter}</text></g>`;
};
function squareSvg(
  { at, see, color, round, eyes }: PaintedSquare,
  light: Light,
): string {
  const up = round / 0.2;
  const body = `<rect x="-0.5" y="-0.5" width="1" height="1" rx="${n(round)}"`;
  const shade =
    up > 0
      ? `<g transform="translate(0.04 0.08)">${body} fill="#000" opacity="${n(0.3 * up)}"/></g>`
      : "";
  const rim =
    eyes === null
      ? ""
      : ` stroke="#9a9dc0" stroke-width="0.03" stroke-opacity="${n(0.7 * Math.min(1, eyes.wide))}"`;
  const eye = (dx: number): string =>
    `<g transform="translate(${dx} -0.05) scale(${n(eyes!.wide)} ${n(Math.max(NO_EYE, eyes!.open))})"><circle r="0.2" fill="#f1ede2"/><circle cx="${n(eyes!.look[0] * 0.085)}" cy="${n(eyes!.look[1] * 0.085)}" r="0.105" fill="#141317"/></g>`;
  return `<g ${moved(at)}${seen(see)}>${shade}${body} fill="${color ?? COLORS[light].block}"${rim}/>${eyes === null ? "" : eye(-0.22) + eye(0.22)}</g>`;
}
/** A height of 0 would be a drawing of nothing, which some painters refuse. */
const NO_EYE = 0.01;
const propSvg = ({ at, see, shapes }: PaintedProp): string =>
  `<g ${moved(at)}${seen(see)}>${shapes
    .map(({ path, color, line }) =>
      line === undefined
        ? `<path d="${path}" fill="${color}"/>`
        : `<path d="${path}" fill="none" stroke="${color}" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"/>`,
    )
    .join("")}</g>`;

export interface SceneOptions {
  readonly light?: Light;
  /** What ids in it begin with, where several stand in one picture. */
  readonly id?: string;
}

/** A scene with the board it is on and a margin round it, one unit to a square. Sized by whoever places it. */
export function sceneSvg(
  scene: Scene,
  rows: readonly string[],
  { light = "day", id = "s" }: SceneOptions = {},
): string {
  const [tall, wide] = [rows.length, rows[0]?.length ?? 0];
  const color = COLORS[light];
  const isBlack = (r: number, c: number): boolean =>
    (rows[r]?.[c] ?? "#") === "#";
  const paper = new Map(scene.cells.map(({ n, color }) => [n, color]));
  let number = 0;
  const floor = rows
    .flatMap((row, r) =>
      [...row].map((_, c) => {
        const at = `x="${n(c + 0.01)}" y="${n(r + 0.01)}" width="0.98" height="0.98"`;
        const begins =
          !isBlack(r, c) &&
          ((isBlack(r, c - 1) && !isBlack(r, c + 1)) ||
            (isBlack(r - 1, c) && !isBlack(r + 1, c)));
        const counted = begins
          ? `<text x="${n(c + 0.04)}" y="${n(r + 0.29)}" font-size="0.26" ${LETTERS} fill="${color.soft}">${(number += 1)}</text>`
          : "";
        return `<rect ${at} fill="${paper.get(r * wide + c) ?? color.cell}"/>${counted}`;
      }),
    )
    .join("");
  const darkSvg = ({ see, torch }: PaintedDark): string => {
    const all = `x="-0.05" y="-0.05" width="${n(wide + 0.1)}" height="${n(tall + 0.1)}"`;
    const hole =
      torch === null
        ? ""
        : `<radialGradient id="${id}g"><stop offset="0.7" stop-color="#000"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><mask id="${id}m" maskUnits="userSpaceOnUse" ${all}><rect ${all} fill="#fff"/><circle cx="${n(torch.x)}" cy="${n(torch.y)}" r="${n(torch.wide)}" fill="url(#${id}g)"/></mask>`;
    return `${hole}<rect ${all} fill="#0b0d1a" opacity="${n(0.84 * see)}"${torch === null ? "" : ` mask="url(#${id}m)"`}/>`;
  };
  const painted = scene.painted
    .map((one) => {
      if (one.what === "letter") return letterSvg(one, light);
      if (one.what === "square") return squareSvg(one, light);
      return one.what === "prop" ? propSvg(one) : darkSvg(one);
    })
    .join("");
  const { x, y, turn, size } = scene.board;
  const [midX, midY] = [wide / 2, tall / 2];
  const room = 0.03 * wide;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-room)} ${n(-room)} ${n(wide + 2 * room)} ${n(tall + 2 * room)}"><rect x="${n(-room)}" y="${n(-room)}" width="100%" height="100%" fill="${color.page}"/><g ${moved({ x: x + midX, y: y + midY, turn, size })}><g transform="translate(${n(-midX)} ${n(-midY)})"><rect width="${wide}" height="${tall}" fill="${color.line}"/>${floor}${painted}<rect x="-0.02" y="-0.02" width="${n(wide + 0.04)}" height="${n(tall + 0.04)}" fill="none" stroke="${color.block}" stroke-width="0.04"/></g></g></svg>`;
}
