// Reading a TV's code as typed (PROTOCOL.md §12b "Reading a code"), the one rule every reader
// applies and vectors/party/seat.json pins. The client reads it before it sends, so a typo is
// caught in the field; the API reads it again and is the authority.
//
// The web never reads a code from a URL it was opened with: this reads only what a member typed
// into Show on a TV, inside the room (§12b step 2).
import {
  SCREEN_CODE_ALPHABET,
  SCREEN_CODE_LENGTH,
  SCREEN_CODE_PATTERN,
} from "@crossy/protocol";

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

const ALPHABET = new Set(SCREEN_CODE_ALPHABET);

/** What Show on a TV's six squares keep of what was typed or pasted: a whole code, or the TV's
 * link, read by the one rule; any other link, nothing; else only the characters a code can hold,
 * raised by ASCII rules (INV-1), up to six. */
export function squaresOf(raw: string): string {
  const whole = readScreenCode(raw);
  if (whole !== null) return whole;
  if (/^https?:\/\//i.test(raw)) return "";
  let kept = "";
  for (const ch of asciiUpper(raw)) {
    if (!ALPHABET.has(ch)) continue;
    kept += ch;
    if (kept.length === SCREEN_CODE_LENGTH) break;
  }
  return kept;
}

/** The squares after the field changed from `current` to `raw`. A refused code (`stale`) stands
 * until the next key, which starts over: a key typed after it is the first square, a deletion
 * clears it, and a paste over it is read whole. */
export function nextSquares(
  raw: string,
  current: string,
  stale: boolean,
): string {
  if (!stale) return squaresOf(raw);
  if (raw.length < current.length) return "";
  if (raw.startsWith(current)) return squaresOf(raw.slice(current.length));
  return squaresOf(raw);
}
