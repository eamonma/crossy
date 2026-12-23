// How the crews routes say no (PROTOCOL.md section 12d, "Limits and errors"). A use case returns a
// refusal, and only here does one become a status and a sentence.
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { CREW_ERRORS } from "@crossy/protocol";
import type { CrewErrorBody, CrewErrorCode } from "@crossy/protocol";
import { fail } from "../http/errors";
import type { ApiErrorCode } from "../http/errors";

/** Section 12's codes that a crews use case answers with too. */
type SharedCode = Extract<
  ApiErrorCode,
  | "DENIED"
  | "FORBIDDEN"
  | "GAME_NOT_FOUND"
  | "NAME_INVALID"
  | "NAME_TOO_LONG"
  | "PUZZLE_NOT_FOUND"
>;

/** The code, and the facts its body carries. */
export type Refusal =
  | (Readonly<Omit<CrewErrorBody, "message" | "error">> & {
      readonly error: CrewErrorCode | SharedCode;
    })
  | { readonly error: "RATE_LIMITED"; readonly retryAfterSec: number };

export const isRefusal = (result: object): result is Refusal =>
  "error" in result;

const MESSAGES: Record<CrewErrorCode | SharedCode, string> = {
  CREW_NOT_FOUND: "no such crew",
  CREW_LINK_NOT_FOUND: "no crew has this link",
  INVITATION_NOT_FOUND: "no such invitation",
  CREW_KEPT: "a crew you are in or have been asked into keeps this room",
  GAME_ENDED: "this puzzle is over",
  INVITATION_ENDED: "there is nothing to join",
  CREW_LINK_REPLACED: "this link has been replaced",
  NOT_TOGETHER: "you were not all in that room",
  CREW_FULL: "every chair is taken",
  CREW_LIMIT: "you are in as many crews as one person can be",
  DENIED: "you were removed from this",
  FORBIDDEN: "not yours to remove",
  GAME_NOT_FOUND: "no such game",
  NAME_INVALID: "the name has characters that are not allowed",
  NAME_TOO_LONG: "the name is too long",
  PUZZLE_NOT_FOUND: "no such puzzle",
};

const isCrewCode = (code: string): code is CrewErrorCode => code in CREW_ERRORS;

export function refuse(c: Context, refusal: Refusal): Response {
  if (refusal.error === "RATE_LIMITED") {
    c.header("retry-after", String(refusal.retryAfterSec));
    return fail(c, "RATE_LIMITED", "too many requests; slow down");
  }
  const message = MESSAGES[refusal.error];
  if (!isCrewCode(refusal.error)) return fail(c, refusal.error, message);
  const body: CrewErrorBody = { ...refusal, error: refusal.error, message };
  return c.json(body, CREW_ERRORS[refusal.error] as ContentfulStatusCode);
}
