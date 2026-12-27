// How the asks routes say no (PROTOCOL.md section 12h). A use case returns a refusal, and only here does
// one become a status and a sentence. No refusal says anything private of the person asked.
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ASK_ERRORS } from "@crossy/protocol";
import type { AskErrorCode, AskGameEnd } from "@crossy/protocol";
import { fail } from "../http/errors";

export type Refusal =
  | {
      readonly error:
        | AskErrorCode
        | "DENIED"
        | "FORBIDDEN"
        | "GAME_NOT_FOUND"
        | "NOT_PARTICIPANT";
    }
  | { readonly error: "GAME_ENDED"; readonly how: AskGameEnd }
  | { readonly error: "RATE_LIMITED"; readonly retryAfterSec: number };

const MESSAGES: Record<
  Exclude<Refusal["error"], "GAME_ENDED" | "RATE_LIMITED">,
  string
> = {
  ASK_ENDED: "no question lets you into this room",
  CANNOT_ASK: "this person is neither in the room nor in a crew with you",
  CLUE_FILLED: "this clue is filled in",
  CLUE_NOT_FOUND: "the puzzle has no such clue",
  DENIED: "removed from this game",
  FORBIDDEN: "not yours to ask",
  GAME_NOT_FOUND: "no such game",
  NOT_PARTICIPANT: "not a member of this game",
};

const isAskCode = (code: string): code is AskErrorCode => code in ASK_ERRORS;

export function refuse(c: Context, refusal: Refusal): Response {
  if (refusal.error === "RATE_LIMITED") {
    c.header("retry-after", String(refusal.retryAfterSec));
    return fail(c, "RATE_LIMITED", "too many requests; slow down");
  }
  if (refusal.error === "GAME_ENDED")
    return fail(c, "GAME_ENDED", "this puzzle is over", { how: refusal.how });
  const { error } = refusal;
  const message = MESSAGES[error];
  return isAskCode(error)
    ? c.json({ error, message }, ASK_ERRORS[error] as ContentfulStatusCode)
    : fail(c, error, message);
}
