// The Settings copy that depends on a code or a state: which catalog key each one reads. The
// words themselves live in copy/settings.yaml (docs/design/copy-catalog.md), read through
// @crossy/copy/web; static strings are read there directly by the components.
import { Copy } from "@crossy/copy/web";
import type { IdentitySession, SetReactionSetReason } from "../../identity";
import type { EndOfWord, SpaceBehavior } from "../../input/prefs";

const C = Copy.settings;

/** The signed-in line, a select on the provider code ("unknown" when absent), or a guest. */
export function accountLineOf(session: IdentitySession): string {
  if (session.isAnonymous) return C.account.guest;
  return C.account.signedIn({ provider: session.provider ?? "unknown" });
}

/** The sentence for each reaction-set save failure, keyed on the stable code (PROTOCOL.md §12). */
export function reactionSetErrorOf(reason: SetReactionSetReason): string {
  switch (reason) {
    case "REACTION_SET_INVALID":
      return C.reactions.error.invalid;
    case "REACTION_SET_DUPLICATE":
      return C.reactions.error.duplicate;
    case "REACTION_SET_LENGTH":
      return C.reactions.error.length;
    case "rate_limited":
      return Copy.common.errors.rateLimited;
    case "network":
      return Copy.common.errors.network;
    case "unauthorized":
      return C.reactions.error.unauthorized;
    case "unknown":
      return C.reactions.error.unknown;
  }
}

/** Position (counted from 1), then the emoji. Never "slot". */
export function reactionAriaLabel(index: number, emoji: string): string {
  return C.reactions.position({ position: index + 1, emoji });
}

export type DeleteFailure = "network" | "unauthorized" | "unknown";

/** The inline line under Delete account. Never "Nothing changed": the API commits the tombstone
 *  before the vendor call, so a failure can leave a partial deletion that a retry completes. */
export function deleteFailureOf(reason: DeleteFailure): string {
  switch (reason) {
    case "network":
      return Copy.common.errors.network;
    case "unauthorized":
      return C.account.deleteError.unauthorized;
    case "unknown":
      return C.account.deleteError.unknown;
  }
}

/** The explanations under the Solving controls, which change with the value. */
export const solvingCopyOf = {
  skip: (on: boolean): string =>
    on ? C.solving.skipFilled.on : C.solving.skipFilled.off,
  end: (value: EndOfWord): string =>
    value === "first-blank"
      ? C.solving.endOfWord.firstBlankExplanation
      : C.solving.endOfWord.nextClueExplanation,
  backspace: (on: boolean): string =>
    on ? C.solving.backspace.on : C.solving.backspace.off,
  space: (value: SpaceBehavior): string =>
    value === "switch-direction" ? C.solving.space.on : C.solving.space.off,
};
