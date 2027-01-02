// ipuz translator (PROTOCOL.md section 12, "Puzzle files"; DESIGN.md section 7, D21). The envelope document is
// a STRING: the text of the file. packages/puzzle-files reads the text.
import { readIpuz } from "@crossy/puzzle-files";
import { PLAYED, toIngest } from "./fromFile";
import { reject } from "./ingest";
import type { IngestResult } from "./ingest";

export const translateIpuz = (document: unknown): IngestResult =>
  typeof document === "string"
    ? toIngest(readIpuz(document, PLAYED))
    : reject("VALIDATION", "an ipuz document must be the file's text");
