// Draws a scene on a canvas laid over the board, in the board's own units, so a letter here stands
// where the board will draw it. A canvas because everything on it changes together, sixty times a
// second; it is there only while something moves, and the board under it is not touched.
import { rebusFace } from "../../grid/parts/rebusFace";
import { PLACE } from "../../grid/corners";
import { UNIT, xOf, yOf } from "../../grid/units";
import type { Scene, Tile } from "./scene";

const FACE = rebusFace("A");
/** How far a shadow reaches. */
const SOFT = 9;

export interface Paints {
  readonly paper: string;
  readonly block: string;
  readonly theme: string;
  readonly rule: string;
  readonly frame: string;
  readonly ink: string;
  readonly suggestion: string;
  readonly ghost: string;
  readonly light: string;
  readonly number: string;
  readonly wrong: string;
  readonly dead: string;
  readonly heat: string;
  readonly ring: string;
  readonly font: string;
}

const NAMES = {
  paper: "--cell-default",
  block: "--cell-block",
  theme: "--cell-theme",
  rule: "--stroke",
  frame: "--board-frame",
  ink: "--letter",
  suggestion: "--letter-pencil",
  ghost: "--letter-preview",
  light: "--autofill-light",
  number: "--clue-number",
  wrong: "--error-ink",
  dead: "--cell-error",
  heat: "--autofill-heat",
  ring: "--autofill-ring",
} as const;

/** The board's paints as they are where `at` stands, in this look. */
export function readPaints(at: HTMLElement): Paints {
  // A token can point at another, so the browser is asked for the colour, not the text.
  const probe = at.ownerDocument.createElement("i");
  probe.style.display = "none";
  at.append(probe);
  const read = (name: string) => {
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const paints = Object.fromEntries(
    Object.entries(NAMES).map(([key, name]) => [key, read(name)]),
  ) as Record<keyof typeof NAMES, string>;
  const font = getComputedStyle(at).fontFamily;
  probe.remove();
  return { ...paints, font };
}

/** From one colour to another in a few steps: a letter cools through them as it settles. */
const STEPS = 12;
function ramp(from: string, to: string): string[] {
  return Array.from(
    { length: STEPS + 1 },
    (_, i) =>
      `color-mix(in srgb, ${from} ${Math.round((i / STEPS) * 100)}%, ${to})`,
  );
}

/** How far a square's ground is covered, nought to one. */
const washed = ({ light, dead, heat, ink }: Scene, q: number): number =>
  Math.max(light[q]!, dead[q]!, heat[q]! * (1 - ink[q]!));

export interface Painter {
  draw(scene: Scene): void;
  /** Take the board's paints and the canvas's size again. */
  refresh(): void;
}

/**
 * `whole`: the scene is all there is, so it draws the squares and lines too and hides the board
 * under it. Otherwise it draws only what autofill adds.
 */
export function createPainter(
  g: CanvasRenderingContext2D,
  { whole }: { whole: boolean },
): Painter {
  const { canvas } = g;
  let paints: Paints;
  let inks: string[];
  let shadow: HTMLCanvasElement | null = null;
  let measured = 0;

  const refresh = () => {
    paints = readPaints(canvas);
    inks = ramp(paints.ink, paints.suggestion);
    shadow = null;
    measured = 0;
  };
  refresh();

  /** The soft shadow along a tile's foot and, turned, along its sides: drawn once, stretched to
   * fit. Only what shows outside the tile is drawn: a whole blurred square under every tile costs a
   * slow machine its frames. */
  const shadowOf = (scale: number): HTMLCanvasElement => {
    if (shadow !== null) return shadow;
    shadow = canvas.ownerDocument.createElement("canvas");
    shadow.width = 1;
    shadow.height = Math.ceil(SOFT * scale);
    const s = shadow.getContext("2d")!;
    const fade = s.createLinearGradient(0, 0, 0, shadow.height);
    for (let i = 0; i <= 6; i++)
      fade.addColorStop(i / 6, `rgb(0 0 0 / ${(1 - i / 6) ** 2.4})`);
    s.fillStyle = fade;
    s.fillRect(0, 0, 1, shadow.height);
    return shadow;
  };
  const shade = (
    scale: number,
    t: Tile,
    beside: (x: number, y: number) => boolean,
  ) => {
    const image = shadowOf(scale);
    const strength = t.alpha * t.lift;
    if (!beside(0, 1)) {
      g.globalAlpha = 0.3 * strength;
      g.drawImage(image, t.x, t.y + UNIT - 2 * t.lift, UNIT, SOFT);
    }
    g.globalAlpha = 0.12 * strength;
    for (const side of [-1, 1]) {
      if (beside(side, 0)) continue;
      g.save();
      g.translate(side < 0 ? t.x : t.x + UNIT, t.y - 2 * t.lift);
      g.transform(0, 1, side, 0, 0, 0);
      g.drawImage(image, 0, 0, UNIT, SOFT * 0.7);
      g.restore();
    }
  };

  return {
    refresh,
    draw(scene) {
      const { shape } = scene;
      const width = canvas.clientWidth;
      if (width === 0) return;
      if (measured !== width) {
        measured = width;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round((width * ratio * shape.rows) / shape.cols);
        shadow = null;
      }
      const W = shape.cols * UNIT;
      const H = shape.rows * UNIT;
      const scale = canvas.width / W;
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, W, H);
      g.globalAlpha = 1;
      const n = shape.cols * shape.rows;
      if (whole) {
        g.fillStyle = paints.paper;
        g.fillRect(0, 0, W, H);
      }

      const wash = (paint: string, strength: Float32Array, most: number) => {
        g.fillStyle = paint;
        for (let q = 0; q < n; q++) {
          if (strength[q]! < 0.02) continue;
          g.globalAlpha = strength[q]! * most;
          g.fillRect(xOf(shape, q), yOf(shape, q), UNIT, UNIT);
        }
      };
      g.fillStyle = paints.heat;
      for (let q = 0; q < n; q++) {
        // A square whose letter is known has nothing left to be hard.
        const heat = scene.heat[q]! * (1 - scene.ink[q]!);
        if (heat < 0.02) continue;
        g.globalAlpha = heat;
        g.fillRect(xOf(shape, q), yOf(shape, q), UNIT, UNIT);
      }
      // Over a board that is there, its numbers show through.
      wash(paints.light, scene.light, whole ? 1 : 0.8);
      wash(paints.dead, scene.dead, 0.9);

      // A tile at rest is part of the grid: under the lines.
      g.fillStyle = paints.theme;
      for (const t of scene.tiles) {
        if (t.lift > 0.5) continue;
        g.globalAlpha = t.alpha * (1 - t.lift * 2);
        g.fillRect(t.x, t.y, UNIT, UNIT);
      }

      if (whole) {
        g.fillStyle = paints.block;
        for (let q = 0; q < n; q++) {
          const dark = scene.black[q]!;
          if (dark < 0.01) continue;
          const over = scene.drop[q]! ** 3 * 0.3;
          const side = UNIT * (1 + over);
          g.globalAlpha = dark;
          g.fillRect(
            xOf(shape, q) - (side - UNIT) / 2,
            yOf(shape, q) - (side - UNIT) / 2,
            side,
            side,
          );
        }
        g.globalAlpha = 1;
        g.strokeStyle = paints.rule;
        g.lineWidth = 0.6;
        g.beginPath();
        for (let c = 0; c <= shape.cols; c++) {
          g.moveTo(c * UNIT, 0);
          g.lineTo(c * UNIT, H);
        }
        for (let r = 0; r <= shape.rows; r++) {
          g.moveTo(0, r * UNIT);
          g.lineTo(W, r * UNIT);
        }
        g.stroke();
      }

      g.textBaseline = "alphabetic";
      if (scene.numbersInk > 0.02) {
        const { x, y, size, weight } = PLACE.number;
        g.textAlign = "left";
        g.font = `${weight} ${size}px ${paints.font}`;
        g.fillStyle = paints.number;
        for (const [q, number] of scene.numbers) {
          // The board under this has its own numbers, so only the ones a wash is over are drawn.
          g.globalAlpha = whole
            ? scene.numbersInk
            : Math.min(1, washed(scene, q) * 1.2);
          g.fillText(String(number), xOf(shape, q) + x, yOf(shape, q) + y);
        }
      }
      g.textAlign = "center";
      g.fillStyle = paints.ink;
      g.globalAlpha = 1;
      for (const [q, value] of scene.own) {
        const face = rebusFace(value);
        g.font = `400 ${face.size}px ${paints.font}`;
        face.lines.forEach((line, i) =>
          g.fillText(
            line,
            xOf(shape, q) + face.x,
            yOf(shape, q) + face.baselines[i]!,
          ),
        );
      }
      g.font = `400 ${FACE.size}px ${paints.font}`;
      const base = FACE.baselines[0]!;
      g.fillStyle = paints.ghost;
      for (let q = 0; q < n; q++) {
        const ink = scene.ghostInk[q]! * (1 - scene.ink[q]!);
        if (ink < 0.03) continue;
        g.globalAlpha = ink;
        g.fillText(
          String.fromCharCode(scene.ghost[q]!),
          xOf(shape, q) + FACE.x,
          yOf(shape, q) + base,
        );
      }
      for (let q = 0; q < n; q++) {
        const ink = scene.ink[q]!;
        if (ink < 0.02 || scene.letter[q] === 0) continue;
        g.globalAlpha = ink;
        g.fillStyle = inks[Math.round(scene.fresh[q]! * STEPS)]!;
        g.fillText(
          String.fromCharCode(scene.letter[q]!),
          xOf(shape, q) + FACE.x,
          yOf(shape, q) + base + (1 - ink) * 3,
        );
      }

      g.fillStyle = paints.wrong;
      for (let q = 0; q < n; q++) {
        if (scene.wrongInk[q]! < 0.02) continue;
        g.globalAlpha = scene.wrongInk[q]!;
        g.fillText(
          String.fromCharCode(scene.wrong[q]!),
          xOf(shape, q) + FACE.x,
          yOf(shape, q) + base,
        );
      }
      for (let q = 0; q < n; q++) {
        const ink = scene.cross[q]!;
        if (ink < 0.02) continue;
        const x = xOf(shape, q);
        const y = yOf(shape, q);
        g.globalAlpha = ink;
        g.strokeStyle = paints.wrong;
        g.lineWidth = 1.8;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(x + 26, y + 4);
        g.lineTo(x + 32, y + 10);
        g.moveTo(x + 32, y + 4);
        g.lineTo(x + 26, y + 10);
        g.stroke();
      }
      // Where the search keeps failing: a ring in the middle of the square, where no other mark of
      // the board stands, larger the oftener.
      const most = Math.max(1, ...scene.failures);
      g.strokeStyle = paints.ring;
      g.lineWidth = 1.6;
      for (let q = 0; q < n; q++) {
        if (scene.failures[q] === 0 || scene.ink[q]! > 0.5) continue;
        const share = Math.sqrt(scene.failures[q]! / most);
        g.globalAlpha = 0.35 + 0.65 * share;
        g.beginPath();
        g.arc(
          xOf(shape, q) + UNIT / 2,
          yOf(shape, q) + UNIT / 2,
          2.5 + 7 * share,
          0,
          Math.PI * 2,
        );
        g.stroke();
      }

      // Tiles that are up go over everything: shadows first, so none falls on another tile.
      scene.tiles.forEach((t, i) => {
        if (t.lift < 0.02) return;
        // Where the next letter of the word is right there, there is no edge.
        const near = [scene.tiles[i - 1], scene.tiles[i + 1]].filter(
          (o) => o?.entry === t.entry,
        );
        shade(scale, t, (x, y) =>
          near.some(
            (o) =>
              Math.abs(o!.x - t.x - x * UNIT) < 5 &&
              Math.abs(o!.y - t.y - y * UNIT) < 5,
          ),
        );
      });
      for (const t of scene.tiles) {
        const up = 1 + 0.035 * t.lift;
        const side = UNIT * up;
        const x = t.x - (side - UNIT) / 2;
        const y = t.y - (side - UNIT) / 2 - 3 * t.lift;
        if (t.lift >= 0.02) {
          g.globalAlpha = t.alpha * Math.min(1, t.lift * 2);
          g.fillStyle = paints.theme;
          g.fillRect(x, y, side, side);
        }
        g.globalAlpha = t.alpha;
        g.fillStyle = paints.ink;
        g.fillText(t.letter, t.x + FACE.x, y + base * up);
      }
      if (whole) {
        g.globalAlpha = 1;
        g.strokeStyle = paints.frame;
        g.lineWidth = 2;
        g.strokeRect(1, 1, W - 2, H - 2);
      }
      g.globalAlpha = 1;
    },
  };
}
