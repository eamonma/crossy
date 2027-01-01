// A hand as text: base64url with no padding (../HAND.md, "As text"). Written out here because a platform's own decoder
// lets through what another's does not.
import { handBytes, LONGEST_BYTES, readHand, VERSION } from "./hand";
import type { Hand, HandRead } from "./hand";

const LETTERS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export const LONGEST_TEXT = Math.ceil((LONGEST_BYTES * 4) / 3);

/** Null for a hand that has no bytes. */
export function handText(hand: Hand): string | null {
  const bytes = handBytes(hand);
  if (bytes === null) return null;
  let [text, held, bits] = ["", 0, 0];
  for (const byte of bytes) {
    held = (held << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      text += LETTERS[held >> bits];
      held &= (1 << bits) - 1;
    }
  }
  return bits > 0 ? text + LETTERS[held << (6 - bits)] : text;
}

export function readHandText(text: string): HandRead {
  const start = decoded(text.slice(0, 4));
  if (start === null) return { refused: "text" };
  if (start.length > 0 && start[0] !== VERSION) return { refused: "version" };
  if (text.length > LONGEST_TEXT) return { refused: "long" };
  const bytes = decoded(text);
  return bytes === null ? { refused: "text" } : readHand(bytes);
}

function decoded(text: string): number[] | null {
  if (text.length % 4 === 1) return null;
  const bytes: number[] = [];
  let [held, bits] = [0, 0];
  for (let at = 0; at < text.length; at++) {
    const six = LETTERS.indexOf(text[at]!);
    if (six < 0) return null;
    held = (held << 6) | six;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    bytes.push(held >> bits);
    held &= (1 << bits) - 1;
  }
  return held === 0 ? bytes : null;
}
