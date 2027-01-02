// Reading bytes that may be anything: nothing here throws for a place that is not there.

export const u16 = (bytes: Uint8Array, at: number): number =>
  (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8);

/** Each byte as the character of its own number. */
export const latin1 = (text: string): Uint8Array =>
  Uint8Array.from(text, (c) => c.charCodeAt(0));

/** Where some bytes first are, from a place on, or -1. */
export function indexOfBytes(
  bytes: Uint8Array,
  wanted: Uint8Array,
  from = 0,
): number {
  for (
    let at = bytes.indexOf(wanted[0]!, from);
    at !== -1 && at + wanted.length <= bytes.length;
    at = bytes.indexOf(wanted[0]!, at + 1)
  )
    if (wanted.every((byte, i) => bytes[at + i] === byte)) return at;
  return -1;
}
