// Outbound error frames (PROTOCOL.md §11). Fatality is a property of the code, so it is
// read from the protocol's ERROR_CODES table rather than restated at each call site;
// only INTERNAL is "varies" and this slice never emits it. A fatal error is followed by
// a 1008 close by the caller (PROTOCOL.md §2, §11).

import { ERROR_CODES } from "@crossy/protocol";
import type { DecodeError, ErrorCode, ErrorMessage } from "@crossy/protocol";

/** Build an `error` frame, deriving `fatal` from the §11 table unless overridden. */
export function errorFrame(
  code: ErrorCode,
  message: string,
  options: { readonly commandId?: string; readonly fatal?: boolean } = {},
): ErrorMessage {
  const fatal = options.fatal ?? ERROR_CODES[code].fatal === true;
  const base: ErrorMessage = { type: "error", code, message, fatal };
  return options.commandId === undefined
    ? base
    : { ...base, commandId: options.commandId };
}

/**
 * The reply to a live frame that did not decode (PROTOCOL.md §5, §11), or `null` to drop it.
 * An unknown type is UNKNOWN_TYPE with no commandId. A well-formed command with an invalid value
 * the codec owns (a non-boolean `pencil`, D33) is INVALID_VALUE with its commandId, so the
 * sender's overlay entry clears (§8). A malformed frame has no §11 code and is dropped.
 */
export function decodeFailureReply(error: DecodeError): ErrorMessage | null {
  switch (error.kind) {
    case "unknown_type":
      return errorFrame("UNKNOWN_TYPE", error.detail);
    case "invalid_value":
      return errorFrame(
        "INVALID_VALUE",
        error.detail,
        error.commandId === undefined ? {} : { commandId: error.commandId },
      );
    case "malformed":
      return null;
  }
}
