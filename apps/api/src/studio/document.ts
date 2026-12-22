// A document a device sent, checked and measured before anything is stored. The rules are
// packages/studio's; this adds only what the tables keep beside a document
// (design/studio/ARCHITECTURE.md section 9.1).
import { createHash } from "node:crypto";
import type {
  Preset,
  PuzzleProgress,
  StudioDocument,
} from "@crossy/protocol/studio";
import {
  canonical,
  derive,
  DocumentUnreadable,
  migrate,
  SchemaTooNew,
} from "@crossy/studio";
import type { Refusal } from "./errors";

export interface ReadyDocument {
  /** As it was sent. An older schema is stored as it is, so the client that sent it can open it. */
  readonly document: StudioDocument;
  readonly schemaVersion: number;
  /** The size and the SHA-256 of its canonical JSON. */
  readonly bytes: number;
  readonly digest: string;
  readonly title: string;
  readonly preset: Preset;
  readonly rows: number;
  readonly cols: number;
  readonly progress: PuzzleProgress;
  /** One character for each square: `#` a block, `_` a void, `o` with a letter, `.` without. */
  readonly picture: string;
}

const PROBLEMS_SENT = 50;

export function readDocument(sent: unknown): ReadyDocument | Refusal {
  let latest: StudioDocument;
  try {
    latest = migrate(sent);
  } catch (error) {
    if (error instanceof SchemaTooNew) return { error: "SCHEMA_UNKNOWN" };
    if (error instanceof DocumentUnreadable)
      return {
        error: "DOCUMENT_INVALID",
        problems: error.violations.slice(0, PROBLEMS_SENT),
      };
    throw error;
  }
  const document = sent as StudioDocument;
  const text = canonical(document);
  const { numbers } = derive(latest);
  const { rows, cols, squares } = latest.grid;
  return {
    document,
    schemaVersion: document.schemaVersion,
    bytes: Buffer.byteLength(text),
    digest: createHash("sha256").update(text).digest("hex"),
    // A text column takes no NUL.
    title: latest.meta.title.replaceAll("\0", "").trim(),
    preset: latest.rules.preset,
    rows,
    cols,
    progress: {
      squares: numbers.openSquares,
      filled: numbers.filledSquares,
      entries: numbers.wordCount,
      clued: numbers.cluedEntries,
    },
    picture: squares
      .map((square) => {
        if (square.kind !== "open") return square.kind === "block" ? "#" : "_";
        return square.fill === undefined ? "." : "o";
      })
      .join(""),
  };
}
