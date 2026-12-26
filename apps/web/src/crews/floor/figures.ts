// The titles' animals as the floor stands them (herd.ts): which square of its puzzle each takes, and its
// white porcelain, drawn once from the stills the finish ships. Only the kinds a crew has are fetched.
import type { CrewTile } from "@crossy/protocol";
import { ANIMALS, ANIMAL_KINDS, stillUrl } from "../../endgame/titles/animals";
import { drawPorcelain } from "../../endgame/titles/porcelain";
import { boardOf, restSpots } from "../../endgame/titles/restSpots";
import { clamp } from "./math";
import { SQUARES } from "./measures";

/** Pixels a side of a figure's picture, and where in it its foot is, from the top. */
export const FIGURE = 256;
export const FOOT = ANIMALS.foot[1];

/**
 * Where an animal stands on its puzzle, from the slab's middle, in places: the black square nearest what the
 * title was for, as on the finished board itself, and near the foot of a puzzle that has none. Null for a
 * kind this build has no animal for.
 */
export function spotOn(tile: CrewTile): { x: number; y: number } | null {
  if (tile.lead === null || !ANIMAL_KINDS.has(tile.lead.kind)) return null;
  const { kind, cell } = tile.lead;
  const { rows, cols } = tile;
  const [spot] = restSpots(
    boardOf(tile.mask),
    [{ kind, cells: cell === null ? [] : [cell] }],
    () => true,
  );
  // Never so near an edge that it stands off the slab.
  const [across, down] = [
    Math.max(0, cols / 2 - 3) / SQUARES,
    Math.max(0, rows / 2 - 1) / SQUARES,
  ];
  if (spot == null || "shelf" in spot) return { x: 0, y: down };
  const [c, r] = [spot.block % cols, Math.floor(spot.block / cols)];
  // On its feet, a little below the square's middle.
  return {
    x: clamp((c + 0.5 - cols / 2) / SQUARES, -across, across),
    y: clamp((r + 0.8 - rows / 2) / SQUARES, -down, down),
  };
}

export interface Figure {
  readonly kind: string;
  readonly body: HTMLCanvasElement;
  readonly shadow: HTMLCanvasElement;
}

/** One kind's porcelain, or null where its stills do not come. */
export async function loadFigure(kind: string): Promise<Figure | null> {
  const names = ["bisque", "shade", "sheen", "shadow"] as const;
  try {
    const [bisque, shade, sheen, cast] = await Promise.all(
      names.map(async (name) => {
        const image = new Image();
        image.src = (await stillUrl(kind, FIGURE, name))!;
        await image.decode();
        return image;
      }),
    );
    const [body, shadow] = [picture(), picture()];
    drawPorcelain(
      body.getContext("2d")!,
      { bisque: bisque!, shade: shade!, sheen: sheen! },
      FIGURE,
    );
    shadow.getContext("2d")!.drawImage(cast!, 0, 0, FIGURE, FIGURE);
    return { kind, body, shadow };
  } catch {
    // The puzzle is there without it, and its words say the title all the same.
    return null;
  }
}

function picture(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = FIGURE;
  return canvas;
}
