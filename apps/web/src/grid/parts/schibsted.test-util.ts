// The shipped Schibsted Grotesk's own letter widths, for tests that check the board's type against
// the real face. Reads the package's WOFF directly: the horizontal metrics table through the
// character map, in ems.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { inflateSync } from "node:zlib";

const require = createRequire(import.meta.url);

/** The weights a board draws letters at: 400 on the SVG and HTML squares, 500 and 600 in the kiln. */
export const BOARD_WEIGHTS = [400, 500, 600] as const;

/** Every character a square can hold (PROTOCOL.md: `^[A-Z0-9]{1,10}$`). */
export const SQUARE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function tablesOf(woff: Buffer): (tag: string) => Buffer {
  return (tag) => {
    for (let i = 0; i < woff.readUInt16BE(12); i++) {
      const at = 44 + i * 20;
      if (woff.toString("latin1", at, at + 4) !== tag) continue;
      const offset = woff.readUInt32BE(at + 4);
      const packed = woff.readUInt32BE(at + 8);
      const data = woff.subarray(offset, offset + packed);
      return packed < woff.readUInt32BE(at + 12) ? inflateSync(data) : data;
    }
    throw new Error(`no ${tag} table`);
  };
}

/** The glyph a character maps to, through the map's format 4 subtable. */
function glyphOf(cmap: Buffer, char: number): number {
  let sub = -1;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const offset = cmap.readUInt32BE(4 + i * 8 + 4);
    if (cmap.readUInt16BE(offset) === 4) sub = offset;
  }
  const segments = cmap.readUInt16BE(sub + 6) / 2;
  const word = (row: number, i: number) =>
    sub + 14 + row * segments * 2 + (row > 0 ? 2 : 0) + i * 2;
  for (let i = 0; i < segments; i++) {
    if (char > cmap.readUInt16BE(word(0, i))) continue;
    const start = cmap.readUInt16BE(word(1, i));
    const delta = cmap.readUInt16BE(word(2, i));
    const range = cmap.readUInt16BE(word(3, i));
    if (range === 0) return (char + delta) & 0xffff;
    const glyph = cmap.readUInt16BE(word(3, i) + range + (char - start) * 2);
    return (glyph + delta) & 0xffff;
  }
  throw new Error(`no glyph for ${String.fromCharCode(char)}`);
}

const read = new Map<number, Record<string, number>>();

/** Each square character's advance at `weight`, in ems, as the browser sets it. */
export function schibstedAdvances(weight: number): Record<string, number> {
  const known = read.get(weight);
  if (known !== undefined) return known;
  const table = tablesOf(
    readFileSync(
      require.resolve(
        `@fontsource/schibsted-grotesk/files/schibsted-grotesk-latin-${weight}-normal.woff`,
      ),
    ),
  );
  const unitsPerEm = table("head").readUInt16BE(18);
  const metrics = table("hhea").readUInt16BE(34);
  const cmap = table("cmap");
  const hmtx = table("hmtx");
  const advances = Object.fromEntries(
    [...SQUARE_CHARS].map((c) => {
      const glyph = Math.min(glyphOf(cmap, c.charCodeAt(0)), metrics - 1);
      return [c, hmtx.readUInt16BE(glyph * 4) / unitsPerEm];
    }),
  );
  read.set(weight, advances);
  return advances;
}
