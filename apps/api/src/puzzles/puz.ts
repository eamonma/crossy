// .puz (Across Lite) translator (PROTOCOL.md section 12, "Puzzle files"; DESIGN.md section 7, D21). The
// envelope document is a STRING: standard base64 of the file's bytes. packages/puzzle-files reads them.
import { Buffer } from "node:buffer";
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import { readPuz } from "@crossy/puzzle-files";
import { PLAYED, toIngest } from "./fromFile";
import { reject } from "./ingest";
import type { IngestResult } from "./ingest";

/** Standard base64, optional padding. Stricter than a lenient decoder on purpose. */
const BASE64_SHAPE = /^[A-Za-z0-9+/]*={0,2}$/;

export function translatePuz(document: unknown): IngestResult {
  if (typeof document !== "string")
    return reject(
      "VALIDATION",
      "a puz document must be the base64 file string",
    );
  // Four characters hold three bytes, so this is known before anything is decoded.
  if (document.length > Math.ceil(PUZZLE_FILE_MAX_BYTES / 3) * 4)
    return reject("FILE_TOO_BIG", "the decoded file exceeds the size cap");
  if (
    !BASE64_SHAPE.test(document) ||
    document.replace(/=/g, "").length % 4 === 1
  )
    return reject("VALIDATION", "the document is not valid base64");
  return toIngest(readPuz(Buffer.from(document, "base64"), PLAYED));
}
