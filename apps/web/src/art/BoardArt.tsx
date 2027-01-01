// What is drawn on the board, for every board of one room (PROTOCOL.md section 12, "A picture on the board" and "A
// strip of boards"). The provider reads the pictures once; CrosswordGrid asks for what there is and lays it between
// its squares and all that is written on them. Outside a room, or with Plain grid on, there is nothing.
//
// A maker's pictures alone are elements of the board itself (ArtUnder). Where anything is a drawing, all of it is
// one canvas under the board (drawn/DrawnBoard.tsx).
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { ArtFrame } from "@crossy/protocol";
import type { DrawnLayer, On } from "@crossy/protocol/boards";
import type { Puzzle } from "../domain/types";
import { UNIT, xOf, yOf } from "../grid/units";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { useTheme } from "../ui/useTheme";
import { drawable, isDrawing, loadPicture } from "./pictures";
import type { ReadPicture, ReadyPicture } from "./pictures";
import { usePlainGrid } from "./plainGrid";
import { groundOf } from "./ground";
import { FULL_VEIL, coloursOf, veilFor } from "./veil";

/** A picture that has come, and how it is laid where that is not plainly. */
export type ReadyLayer =
  | (ReadyPicture & { readonly on?: On; readonly strength?: number })
  | DrawnLayer;
export type BoardArt = readonly ReadyLayer[];
/** Pictures and nothing else, each laid as it is. */
export const onlyPictures = (
  art: BoardArt,
): art is readonly (ReadyPicture & { on?: never })[] =>
  art.every(
    (layer) =>
      "image" in layer &&
      layer.on === undefined &&
      layer.strength === undefined,
  );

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
  const layers = drawable(puzzle.art);
  /** The pictures, by their place among the layers, once all that will come have. */
  const [pictures, setPictures] = useState<ReadonlyMap<
    number,
    ReadyPicture
  > | null>(null);
  useEffect(() => {
    if (plain || layers.every(isDrawing)) return;
    let gone = false;
    const held: string[] = [];
    const letGo = (): void => held.forEach((url) => URL.revokeObjectURL(url));
    void Promise.all(
      layers.map(async (layer, i) => {
        if (isDrawing(layer)) return [];
        const one = await loadPicture(
          layer,
          (hash) => reading.current(hash),
          reduced,
        );
        if (one === null) return [];
        held.push(one.url);
        return [[i, one] as const];
      }),
    ).then((found) => {
      if (gone) return letGo();
      setPictures(new Map(found.flat()));
    });
    return () => {
      gone = true;
      setPictures(null);
      letGo();
    };
  }, [layers, plain, reduced]);
  // A drawing came with the puzzle, so it is there from the board's first moment.
  const art = useMemo<BoardArt | null>(() => {
    if (plain) return null;
    const all = layers.flatMap((layer, i): ReadyLayer[] => {
      if (isDrawing(layer)) return [layer];
      const picture = pictures?.get(i);
      const { on, strength } = layer;
      return picture === undefined
        ? []
        : [
            {
              ...picture,
              ...(on !== undefined && { on }),
              ...(strength !== undefined && { strength }),
            },
          ];
    });
    return all.length > 0 ? all : null;
  }, [layers, pictures, plain]);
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
    const { square, letter } = groundOf(at)!;
    paint.fillStyle = `rgb(${square.join()})`;
    paint.fillRect(0, 0, canvas.width, canvas.height);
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
  art: readonly ReadyPicture[];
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
