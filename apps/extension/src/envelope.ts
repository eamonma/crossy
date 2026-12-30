// The {format, document} ingest envelope (PROTOCOL.md section 12). The extension is
// deliberately dumb (D21): the extracted document crosses this boundary verbatim,
// untransformed, and the server ACL is the single translation point.

import type { PicturePlace, SentPicture } from "@crossy/protocol";

/** A format registered in PROTOCOL.md section 12 that this extension can extract. */
export type PuzzleFormat = "guardian" | "nyt" | "amuselabs" | "cells-words";

/** The envelope `POST /puzzles` accepts. `document`'s shape is per-format (section 12). */
export interface Envelope {
  readonly format: PuzzleFormat;
  readonly document: unknown;
  /** The pictures the document names, as far as they could be read (pictures.ts). */
  readonly pictures?: readonly SentPicture[];
}

/** A picture that a document names: which one it is, and where it can be read. */
export interface NamedPicture {
  readonly place: PicturePlace;
  readonly url: string;
}

/** Wrap an extracted document. The document is passed through by reference, untouched. */
export function buildEnvelope(
  format: PuzzleFormat,
  document: unknown,
): Envelope {
  return { format, document };
}
