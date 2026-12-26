/**
 * FNV-1a over ASCII, 32 bits: a small number for a text, the same everywhere. With `after`, the text is what
 * follows one already hashed.
 */
export function hash(text: string, after = 0x811c9dc5): number {
  let h = after;
  for (let i = 0; i < text.length; i += 1)
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
