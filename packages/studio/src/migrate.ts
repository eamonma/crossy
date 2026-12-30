// Opening a saved puzzle (ARCHITECTURE.md, section 4.5; INV-S9). An older document is brought up
// to today's shape by a chain of steps, one per schema version, kept for good. A schema is read one
// release before it is written.
import type { StudioDocument } from "@crossy/protocol/studio";
import { validate } from "./validate";
import type { Violation } from "./validate";

type Json = Record<string, unknown>;
/** STEPS[n] takes a document at schema n to n + 1. */
const STEPS: readonly ((document: Json) => Json)[] = [
  // A black square can be a suggestion. Every one from before is the maker's.
  (document) => ({ ...document, schemaVersion: 2 }),
];
export const SCHEMA_VERSION = 2;

/** The puzzle was saved by a newer Crossy than this one. It is not damaged: reload and open it. */
export class SchemaTooNew extends Error {
  override readonly name = "SchemaTooNew";
}

/** The file is not a puzzle, or a damaged one. */
export class DocumentUnreadable extends Error {
  override readonly name = "DocumentUnreadable";
  constructor(readonly violations: readonly Violation[]) {
    super(
      `not a sound puzzle: ${violations.map(({ rule, at }) => `${rule} ${at}`).join(", ")}`,
    );
  }
}

/** A saved document in today's shape, with any field this version does not know still in it. */
export function migrate(json: unknown): StudioDocument {
  const version = (json as Json | null)?.schemaVersion;
  if (typeof version === "number" && version > SCHEMA_VERSION)
    throw new SchemaTooNew(`saved with schema ${version}`);
  let document = json;
  if (Number.isInteger(version) && (version as number) >= 1)
    for (const step of STEPS.slice((version as number) - 1))
      document = step(document as Json);
  const violations = validate(document);
  if (violations.length > 0) throw new DocumentUnreadable(violations);
  return document as StudioDocument;
}
