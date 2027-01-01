// What is drawn on a room's board: a maker's pictures, read from the room's own address and made ready to draw
// (PROTOCOL.md section 12, "A picture on the board"), and drawings, which come with the puzzle ("A strip of
// boards"). A picture that does not come, or will not open, is not there: the board is the plain grid, with no
// broken mark on it.
import { readLayers } from "@crossy/boards";
import type { ArtFrame, ArtLayer } from "@crossy/protocol";
import type { BoardLayer, DrawnLayer } from "@crossy/protocol/boards";

/** A picture ready to draw: whole, and at an address of this page's own. */
export interface ReadyPicture {
  readonly url: string;
  readonly frame: ArtFrame;
  readonly image: HTMLImageElement;
}

/** Asks the room for the picture with this hash, by whatever lets this page into the room. */
export type ReadPicture = (hash: string) => Promise<Response>;

const NONE: readonly BoardLayer[] = [];
const known = new WeakMap<readonly BoardLayer[], readonly BoardLayer[]>();
/** The layers this page knows how to draw. One that nothing it knows draws is passed over. Read once for each
 * puzzle: a board asks at every letter. */
export function drawable(
  layers: readonly BoardLayer[] | undefined,
): readonly BoardLayer[] {
  if (layers === undefined) return NONE;
  let read = known.get(layers);
  if (read === undefined) known.set(layers, (read = readLayers(layers)));
  return read;
}
export const isDrawing = (layer: BoardLayer): layer is DrawnLayer =>
  "drawing" in layer;

async function open(
  blob: Blob,
): Promise<{ url: string; image: HTMLImageElement }> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { url, image };
  } catch (why) {
    URL.revokeObjectURL(url);
    throw why;
  }
}

/** The first frame alone, for somebody who asked for less motion. */
async function still(image: HTMLImageElement): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
  if (blob === null) throw new Error("no still");
  return blob;
}

/** One picture, or null. Whoever asked lets go of its address when it is done. */
export async function loadPicture(
  { picture, frame }: ArtLayer,
  read: ReadPicture,
  reduced: boolean,
): Promise<ReadyPicture | null> {
  try {
    const answer = await read(picture);
    if (!answer.ok) return null;
    const blob = await answer.blob();
    const opened = await open(blob);
    if (!reduced || blob.type === "image/png") return { ...opened, frame };
    const first = await still(opened.image).finally(() =>
      URL.revokeObjectURL(opened.url),
    );
    return { ...(await open(first)), frame };
  } catch {
    return null;
  }
}
