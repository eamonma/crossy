// How the Slop routes say no (PROTOCOL.md section 12e, "Limits and errors"). A use case returns a refusal,
// and only here does one become a status and a sentence. No message holds the words or anything of a
// puzzle.
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { SLOP_ERRORS } from "@crossy/protocol";
import type { SlopErrorBody, SlopErrorCode } from "@crossy/protocol";
import { refuse as refuseCrew } from "../crews/errors";
import type { Refusal as CrewRefusal } from "../crews/errors";
import { fail } from "../http/errors";
import type { ApiErrorCode } from "../http/errors";

/** Section 12's codes that a Slop use case answers with too. */
type SharedCode = Extract<ApiErrorCode, "DENIED" | "FORBIDDEN">;

/** The code, and the facts its body carries. */
type OwnRefusal = Readonly<Omit<SlopErrorBody, "message" | "error">> & {
  readonly error: SlopErrorCode | SharedCode;
};

/** Asking with a crew, and coming in as one of a crew, can be refused as a crew's own routes refuse. */
export type Refusal = OwnRefusal | CrewRefusal;

export const isRefusal = (result: object): result is Refusal =>
  "error" in result;

const MESSAGES: Record<SlopErrorCode | SharedCode, string> = {
  SLOP_NOT_FOUND: "no such waiting room, or no such ask",
  SLOP_LINK_NOT_FOUND: "no waiting room has this link",
  SLOP_RUNNING: "you have a puzzle being made already",
  SLOP_OVER: "there is nothing to join",
  SLOP_WORDS: "these words cannot be taken",
  SLOP_DAY_FULL: "you have had your puzzles for now",
  SLOP_BUSY: "too many are waiting; try again in a few minutes",
  SLOP_CLOSED: "nothing new is being made for now",
  DENIED: "you were removed from this",
  FORBIDDEN: "not yours to change",
};

const isSlopCode = (code: string): code is SlopErrorCode => code in SLOP_ERRORS;
const isOwn = (refusal: Refusal): refusal is OwnRefusal =>
  refusal.error in MESSAGES;

export function refuse(c: Context, refusal: Refusal): Response {
  if (!isOwn(refusal)) return refuseCrew(c, refusal);
  const message = MESSAGES[refusal.error];
  if (!isSlopCode(refusal.error)) return fail(c, refusal.error, message);
  const body: SlopErrorBody = { ...refusal, error: refusal.error, message };
  return c.json(body, SLOP_ERRORS[refusal.error] as ContentfulStatusCode);
}
