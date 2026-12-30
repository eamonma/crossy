// From the pictures sent beside a document to the layers of its puzzle (PROTOCOL.md section 12, "A picture
// on the board"). The translator that knows the format says which pictures the document has and where each
// lies; this cleans them, keeps them and names them by hash.
//
// A picture is never a reason to refuse a puzzle. One that did not come, is not sound or has nowhere to be
// kept is left out, and that is said. But for an ending's: that there is one says how the puzzle ends, so
// that it is missing is said to nobody (INV-6).
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { PICTURE_PLACES } from "@crossy/protocol";
import type {
  ArtFrame,
  ArtLayer,
  EndingLayer,
  EndingPicture,
  PicturePlace,
  ServerPuzzle,
} from "@crossy/protocol";
import { cleanPicture } from "./clean";
import type { PictureStore } from "./store";

/** A picture that a document says it has, and where it lies on the board. */
export interface PlacedPicture {
  readonly place: PicturePlace;
  readonly frame: ArtFrame;
  readonly alt: string | null;
  /** An ending's that is drawn over the letters. */
  readonly over?: true;
}

export type SentPictures = ReadonlyMap<PicturePlace, string>;

/** The pictures of an envelope, one for each place. Anything else among them is passed over. */
export function readSent(raw: unknown): SentPictures {
  const sent = new Map<PicturePlace, string>();
  if (!Array.isArray(raw)) return sent;
  for (const one of raw.slice(0, PICTURE_PLACES.length) as unknown[]) {
    if (typeof one !== "object" || one === null) continue;
    const { place, data } = one as Record<string, unknown>;
    const known = PICTURE_PLACES.find((name) => name === place);
    if (known !== undefined && typeof data === "string" && !sent.has(known))
      sent.set(known, data);
  }
  return sent;
}

/** The furthest a picture may lie from the grid, and the longest a side of it may be, in squares: the
 * largest grid there is on every side of itself. */
const FAR = 25;
const LONG = 75;
const isFrame = ({ x, y, w, h }: ArtFrame): boolean =>
  [x, y].every((at) => Math.abs(at) <= FAR) &&
  [w, h].every((side) => side > 0 && side <= LONG);

async function keep(store: PictureStore, data: string): Promise<string | null> {
  const picture = cleanPicture(Buffer.from(data, "base64"));
  if (picture === null) return null;
  const hash = createHash("sha256").update(picture.bytes).digest("hex");
  try {
    await store.put(hash, picture.bytes, picture.type);
    return hash;
  } catch (why) {
    console.error("a picture was not kept:", (why as Error).message);
    return null;
  }
}

/** The puzzle with the pictures that could be kept, and whether the board is without one of its own. */
export async function placePictures(
  store: PictureStore | undefined,
  puzzle: ServerPuzzle,
  placed: readonly PlacedPicture[],
  sent: SentPictures,
): Promise<{ readonly puzzle: ServerPuzzle; readonly missing: boolean }> {
  const art: ArtLayer[] = [];
  const ending: EndingLayer[] = [];
  let missing = false;
  for (const { place, frame, alt, over } of placed) {
    const data = sent.get(place);
    const hash =
      store === undefined || data === undefined || !isFrame(frame)
        ? null
        : await keep(store, data);
    if (place === "ending") {
      if (hash !== null)
        ending.push({
          picture: hash as EndingPicture,
          alt,
          frame,
          ...(over && { over }),
        });
    } else if (hash === null) missing = true;
    else art.push({ picture: hash, alt, frame });
  }
  return {
    puzzle: {
      ...puzzle,
      ...(art.length > 0 && { art }),
      ...(ending.length > 0 && { ending: { art: ending } }),
    },
    missing,
  };
}
