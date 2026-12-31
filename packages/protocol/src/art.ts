// A picture on a puzzle's board (PROTOCOL.md section 12, "A picture on the board"). The puzzle holds where
// each picture goes and the hash of it; the bytes are kept beside the puzzle and read by their own route.

/** Where a picture lies, in squares from the grid's top left corner. It may pass the grid's edge. */
export interface ArtFrame {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * One layer of what is drawn on a board. A layer is named by what draws it, and a picture is the only thing
 * that does. A client passes over a layer that has no name it knows, so another can be added.
 */
export interface ArtLayer {
  /** The SHA-256 of the picture's bytes, 64 lowercase hex digits. */
  readonly picture: string;
  /** The maker's words for whoever cannot see the picture, or null when there are none. */
  readonly alt: string | null;
  readonly frame: ArtFrame;
}

/**
 * The hash of a picture that is shown once the puzzle is solved. It says how the puzzle ends, so it is an
 * answer: the brand keeps it out of every client-facing payload, as `Solution`'s does (INV-6).
 */
export type EndingPicture = string & { readonly __endingBrand: unique symbol };

/** A layer of an ending. `over` draws it over the letters, which nothing on a board being solved may do. */
export interface EndingLayer extends Omit<ArtLayer, "picture"> {
  readonly picture: EndingPicture;
  readonly over?: true;
}

/**
 * An ending's picture once it may be shown: named in the answer of `GET /games/{id}/ending`, which only a
 * completed game gives, and in nothing else. It has a brand of its own, so that another payload cannot carry
 * it unseen (INV-6).
 */
export type ShownEndingPicture = string & {
  readonly __shownEndingBrand: unique symbol;
};

/** A layer of an ending as the people of a completed game are told of it. */
export interface ShownEndingLayer extends Omit<ArtLayer, "picture"> {
  readonly picture: ShownEndingPicture;
  readonly over?: true;
}

/** The answer of `GET /games/{id}/ending` (PROTOCOL.md section 12). */
export interface ShownEnding {
  readonly art: readonly ShownEndingLayer[];
}

/** The one way an ending leaves the server. Whoever calls it has made sure that the game is completed. */
export function showEnding(layers: readonly EndingLayer[]): ShownEnding {
  return {
    art: layers.map(({ picture, alt, frame, over }) => ({
      picture: picture as string as ShownEndingPicture,
      alt,
      frame,
      ...(over && { over }),
    })),
  };
}

export const PICTURE_HASH = /^[0-9a-f]{64}$/;

/** The kinds of picture that are kept. SVG never is: it is a program. */
export const PICTURE_TYPES = ["image/png", "image/gif", "image/webp"] as const;
export type PictureType = (typeof PICTURE_TYPES)[number];

/** Which of a puzzle's pictures one is, in the envelope of `POST /puzzles`. */
export const PICTURE_PLACES = ["board", "ending"] as const;
export type PicturePlace = (typeof PICTURE_PLACES)[number];

/** A picture as it is sent beside the document: standard base64 of its bytes. */
export interface SentPicture {
  readonly place: PicturePlace;
  readonly data: string;
}

/** The largest picture that is read, and the longest side of one. */
export const PICTURE_MAX_BYTES = 4 << 20;
export const PICTURE_MAX_SIDE = 2048;
