// The pairing code (PROTOCOL.md section 12b): six characters of a 28-character alphabet, drawn by
// a CSPRNG, and the one rule every reader of a typed or scanned code applies. INV-1: the reader
// maps a-z to A-Z and changes nothing else; no locale-aware or Unicode casing anywhere.
import { randomInt } from "node:crypto";
import {
  SCREEN_CODE_ALPHABET,
  SCREEN_CODE_LENGTH,
  SCREEN_CODE_PATTERN,
} from "@crossy/protocol";

/** A fresh code, each character uniform over the alphabet (`randomInt` rejects modulo bias). */
export function mintScreenCode(): string {
  let code = "";
  for (let i = 0; i < SCREEN_CODE_LENGTH; i += 1) {
    code += SCREEN_CODE_ALPHABET[randomInt(SCREEN_CODE_ALPHABET.length)];
  }
  return code;
}

/** ASCII-only lowercasing (INV-1): `A`-`Z` to `a`-`z`, every other code unit unchanged. */
function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) + 32),
  );
}

/** ASCII-only uppercasing (INV-1): `a`-`z` to `A`-`Z`, every other code unit unchanged. */
function asciiUpper(s: string): string {
  return s.replace(/[a-z]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 32),
  );
}

/**
 * The link reading: an input that starts with `http://` or `https://` (ASCII, either case) is a
 * link, and its code is its path's one segment under `/tv/`. A query or fragment is ignored. Any
 * other link is no code (`null`); an input that is not a link is returned unchanged.
 */
function unwrapLink(input: string): string | null {
  const head = asciiLower(input.slice(0, 8));
  let rest: string;
  if (head.startsWith("https://")) rest = input.slice(8);
  else if (head.startsWith("http://")) rest = input.slice(7);
  else return input;
  const end = rest.search(/[?#]/);
  const beforeQuery = end === -1 ? rest : rest.slice(0, end);
  const slash = beforeQuery.indexOf("/");
  if (slash === -1) return null;
  const match = /^\/tv\/([^/]+)$/.exec(beforeQuery.slice(slash));
  return match === null ? null : match[1]!;
}

/**
 * Read a typed or scanned code to its canonical six characters, or `null` when it is no code.
 * Unwrap a `/tv/{code}` link, remove ASCII whitespace (tab, line feed, carriage return, space) and
 * `-`, map `a`-`z` to `A`-`Z`, and require `^[3479A-HJ-NP-Z]{6}$`.
 */
export function readScreenCode(input: string): string | null {
  const unwrapped = unwrapLink(input);
  if (unwrapped === null) return null;
  const code = asciiUpper(unwrapped.replace(/[\t\n\r -]/g, ""));
  return SCREEN_CODE_PATTERN.test(code) ? code : null;
}
