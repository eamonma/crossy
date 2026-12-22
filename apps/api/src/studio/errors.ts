// How the Studio's routes say no (PROTOCOL.md section 12c, "Errors"). A use case returns a refusal,
// and only here does one become a status and a sentence.
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { StudioErrorBody, StudioErrorCode } from "@crossy/protocol/studio";

/** The code, and the facts its body carries. */
export type Refusal = Readonly<Omit<StudioErrorBody, "message">>;

export const isRefusal = (result: object): result is Refusal =>
  "error" in result;

const ANSWERS: Record<StudioErrorCode, [ContentfulStatusCode, string]> = {
  STUDIO_PUZZLE_NOT_FOUND: [404, "no such puzzle"],
  VERSION_NOT_FOUND: [404, "no such version of this puzzle"],
  EDITION_NOT_FOUND: [404, "no such edition"],
  PUZZLE_EXISTS: [409, "this id is taken"],
  PUZZLE_DELETED: [409, "the puzzle is in the trash"],
  VERSION_PUBLISHED: [409, "an edition's version stays as it is"],
  SCHEMA_TOO_OLD: [409, "the saved puzzle has a newer schema; reload"],
  REVISION_MISMATCH: [412, "the puzzle is not at that revision"],
  DOCUMENT_TOO_LARGE: [413, "the body is over 1 MB"],
  DOCUMENT_INVALID: [422, "the document breaks a rule"],
  SCHEMA_UNKNOWN: [422, "the document's schema is newer than this server"],
  NOT_PUBLISHABLE: [422, "the puzzle is not ready to publish"],
  IDEMPOTENCY_KEY_REUSED: [422, "this key published something else"],
  LIMIT_REACHED: [422, "a limit was reached"],
  PRECONDITION_REQUIRED: [428, "name the revision this starts from"],
};

export function refuse(c: Context, refusal: Refusal): Response {
  const [status, message] = ANSWERS[refusal.error];
  const body: StudioErrorBody = { ...refusal, message };
  return c.json(body, status);
}

/**
 * What to log of a fault: its kind, a database's code, and where it was thrown. Never its message,
 * which can quote a body that would not parse or a statement's values (INV-S11).
 */
export function faultForLog(error: unknown): string {
  if (!(error instanceof Error)) return "not an Error";
  const { code } = error as { code?: unknown };
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at .*:\d+:\d+\)?$/.test(line));
  return [`${error.name}${typeof code === "string" ? ` ${code}` : ""}`]
    .concat(frames)
    .join("\n");
}
