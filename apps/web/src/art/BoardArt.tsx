// What a puzzle's maker drew on the board, for every board of one room (PROTOCOL.md section 12, "A picture
// on the board"). The provider reads the pictures once; CrosswordGrid asks for them and lays them between
// its squares and all that is written on them. Outside a room, or with Plain grid on, there are none.
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { ArtFrame } from "@crossy/protocol";
import type { Puzzle } from "../domain/types";
import { UNIT, xOf, yOf } from "../grid/units";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { useTheme } from "../ui/useTheme";
import { drawable, loadPicture } from "./pictures";
import type { ReadPicture, ReadyPicture } from "./pictures";
import { usePlainGrid } from "./plainGrid";
import { FULL_VEIL, coloursOf, veilFor } from "./veil";
import type { Rgb } from "./veil";

export type BoardArt = readonly ReadyPicture[];

const ArtContext = createContext<BoardArt | null>(null);
/** The pictures to draw on a board of this room, or null for the plain grid. */
export const useBoardArt = (): BoardArt | null => useContext(ArtContext);

export function BoardArtProvider({
  puzzle,
  read,
  children,
}: {
  puzzle: Puzzle;
  /** Kept in a ref, so a caller need not hold it still. */
  read: ReadPicture;
  children: ReactNode;
}) {
  const plain = usePlainGrid();
  const reduced = useReducedMotion();
  const reading = useRef(read);
  reading.current = read;
  const [art, setArt] = useState<BoardArt | null>(null);
  const layers = puzzle.art;
  useEffect(() => {
    const wanted = drawable(layers);
    if (plain || wanted.length === 0) return;
    let gone = false;
    const letGo = (pictures: readonly (ReadyPicture | null)[]): void =>
      pictures.forEach((one) => one && URL.revokeObjectURL(one.url));
    let held: BoardArt = [];
    void Promise.all(
      wanted.map((layer) =>
        loadPicture(layer, (hash) => reading.current(hash), reduced),
      ),
    ).then((pictures) => {
      if (gone) return letGo(pictures);
      held = pictures.filter((one) => one !== null);
      if (held.length > 0) setArt(held);
    });
    return () => {
      gone = true;
      setArt(null);
      letGo(held);
    };
  }, [layers, plain, reduced]);
  return <ArtContext.Provider value={art}>{children}</ArtContext.Provider>;
}

type Board = Pick<Puzzle, "cols" | "rows" | "blocks">;

/** Anything drawn on the board, and where it lies. */
export interface Drawn {
  readonly image: CanvasImageSource;
  readonly frame: ArtFrame;
}

/** Points measured across a square. The ones at its very edge are left out: they hold its line. */
const POINTS = 12;

/** How strong a veil the letters need over these pictures, on the ground they are drawn on. */
export function measure(
  at: Element,
  { cols, rows, blocks }: Board,
  art: readonly Drawn[],
): number {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = cols * POINTS;
    canvas.height = rows * POINTS;
    const paint = canvas.getContext("2d", { willReadFrequently: true })!;
    const style = getComputedStyle(at);
    const fill = (name: string): Rgb => {
      paint.fillStyle = style.getPropertyValue(name).trim();
      paint.fillRect(0, 0, canvas.width, canvas.height);
      return [...paint.getImageData(0, 0, 1, 1).data] as unknown as Rgb;
    };
    const letter = fill("--letter");
    const square = fill("--cell-default"); // and the ground is painted
    paint.imageSmoothingQuality = "high";
    for (const { image, frame } of art)
      paint.drawImage(
        image,
        frame.x * POINTS,
        frame.y * POINTS,
        frame.w * POINTS,
        frame.h * POINTS,
      );
    const { data } = paint.getImageData(0, 0, canvas.width, canvas.height);
    const inside = (along: number): boolean => {
      const point = along % POINTS;
      return point > 0 && point < POINTS - 1;
    };
    const colours = coloursOf(data, (i) => {
      const [x, y] = [i % canvas.width, Math.floor(i / canvas.width)];
      const cell = Math.floor(y / POINTS) * cols + Math.floor(x / POINTS);
      return inside(x) && inside(y) && !blocks.has(cell);
    });
    return veilFor(colours, square, letter);
  } catch {
    return FULL_VEIL;
  }
}

/** The bare squares, the pictures over them, and the veil over the open ones. The board's own squares go
 * on top, with nothing in them where a picture may show. Drawn again only for another board or picture,
 * never for a letter. */
export const ArtUnder = memo(function ArtUnder({
  cols,
  rows,
  blocks,
  art,
  veiled = true,
}: Board & {
  art: BoardArt;
  /** False where more is laid on these before the veil is. */
  veiled?: boolean;
}) {
  const { theme, palette } = useTheme();
  const ref = useRef<SVGGElement>(null);
  const [veil, setVeil] = useState(FULL_VEIL);
  useLayoutEffect(() => {
    if (!veiled) return;
    // A frame later, when the page has put on the theme it is being told of.
    const frame = requestAnimationFrame(() => {
      if (ref.current !== null)
        setVeil(measure(ref.current, { cols, rows, blocks }, art));
    });
    return () => cancelAnimationFrame(frame);
  }, [cols, rows, blocks, art, veiled, theme, palette]);

  const squares = (black: boolean): string =>
    Array.from({ length: cols * rows }, (_, cell) => cell)
      .filter((cell) => blocks.has(cell) === black)
      .map(
        (cell) =>
          `M${xOf({ cols }, cell)} ${yOf({ cols }, cell)}h${UNIT}v${UNIT}h${-UNIT}z`,
      )
      .join("");
  const open = squares(false);
  return (
    <g ref={ref} data-art-under pointerEvents="none">
      <path d={open} fill="var(--cell-default)" />
      <path d={squares(true)} fill="var(--cell-block)" />
      {art.map(({ url, frame }) => (
        <image
          key={url}
          href={url}
          x={frame.x * UNIT}
          y={frame.y * UNIT}
          width={frame.w * UNIT}
          height={frame.h * UNIT}
          preserveAspectRatio="none"
        />
      ))}
      {veiled && veil > 0 && (
        <path
          data-art-veil
          d={open}
          fill="var(--cell-default)"
          fillOpacity={veil}
        />
      )}
    </g>
  );
});
