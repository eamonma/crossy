// Reading a TV's code as typed (PROTOCOL.md §12b "Reading a code"), the one rule every reader
// applies and vectors/party/seat.json pins. The client reads it before it sends, so a typo is
// caught in the field; the API reads it again and is the authority.
//
// The web never reads a code from a URL it was opened with: this reads only what a member typed
// into Show on a TV, inside the room (§12b step 2).
import { SCREEN_CODE_PATTERN } from "@crossy/protocol";

/** ASCII-only casing (INV-1): a-z to A-Z, every other code point left alone. */
const asciiUpper = (s: string) =>
  s.replace(/[a-z]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 32));
const asciiLower = (s: string) =>
  s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

/** A link's code: the one segment of a `/tv/` path, its query and fragment ignored. Not a link:
 * the input as it is. Any other link: no code. */
function unwrapLink(input: string): string | null {
  const head = asciiLower(input.slice(0, 8));
  let rest: string;
  if (head.startsWith("https://")) rest = input.slice(8);
  else if (head.startsWith("http://")) rest = input.slice(7);
  else return input;
  const end = rest.search(/[?#]/);
  const path = end === -1 ? rest : rest.slice(0, end);
  const slash = path.indexOf("/");
  if (slash === -1) return null;
  const match = /^\/tv\/([^/]+)$/.exec(path.slice(slash));
  return match === null ? null : (match[1] ?? null);
}

/** The canonical six characters of a typed code, or null when it is no code. */
export function readScreenCode(input: string): string | null {
  const unwrapped = unwrapLink(input);
  if (unwrapped === null) return null;
  const code = asciiUpper(unwrapped.replace(/[\t\n\r -]/g, ""));
  return SCREEN_CODE_PATTERN.test(code) ? code : null;
}
