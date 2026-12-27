// Words the cut letters cannot say, さくら, in the face this browser has for them: how wide they are, and a picture
// of them for the baker to cut as deep as the rest. In a worker as well as on a page.
import { NUMBERS } from "@crossy/long-player";
import type { OwnFace, OwnWidth, Plan } from "@crossy/long-player";

const { size, weight } = NUMBERS.ownFace;
/** Measured this large, for all sizes. */
const SCALE = 100;
/** Drawn finer than the back is, and smoothed down. */
const FINER = 2;

const fontOf = (px: number): string =>
  `${weight} ${px}px system-ui, -apple-system, sans-serif`;
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
let pen: Pen | null = null;
function penOf(px: number): Pen {
  pen ??= (
    typeof document === "undefined"
      ? new OffscreenCanvas(1, 1)
      : document.createElement("canvas")
  ).getContext("2d", { willReadFrequently: true }) as Pen;
  pen.font = fontOf(px);
  return pen;
}

export const ownWidth: OwnWidth = (words) =>
  penOf(size * SCALE).measureText(words).width / SCALE;

/** A picture of each of the words of a back that are drawn this way. */
export const ownFaces = ({ words }: Plan): readonly OwnFace[] =>
  words
    .filter(({ own }) => own)
    .map(({ words: said, high }) => draw(said, high));

function draw(words: string, high: number): OwnFace {
  const k = NUMBERS.points / 1000;
  const px = high * size * k * FINER;
  const width = ownWidth(words) * high;
  const [x, y] = [Math.ceil(high * k * 0.3), Math.ceil(high * k * 1.5)];
  const wide = Math.ceil(width * k) + 2 * x;
  const tall = y + Math.ceil(high * k * 0.6);
  const g = penOf(px);
  g.canvas.width = wide * FINER;
  g.canvas.height = tall * FINER;
  g.font = fontOf(px);
  g.fillText(words, x * FINER, y * FINER);
  const { data } = g.getImageData(0, 0, wide * FINER, tall * FINER);
  const ink = new Uint8Array(wide * tall);
  for (let j = 0; j < tall; j += 1)
    for (let i = 0; i < wide; i += 1) {
      let sum = 0;
      for (let v = 0; v < FINER; v += 1)
        for (let u = 0; u < FINER; u += 1)
          sum +=
            data[((j * FINER + v) * wide * FINER + i * FINER + u) * 4 + 3]!;
      ink[j * wide + i] = sum / FINER ** 2;
    }
  return { ...{ words, high, k, wide, tall, x, y, width }, ink };
}
