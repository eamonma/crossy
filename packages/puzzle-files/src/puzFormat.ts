// How a .puz (Across Lite) file is laid out, and the checksums over it, for whoever reads or writes one.
// The layout is well known and was never published by its maker:
//
//   Header (52 bytes, little-endian u16 where numeric), after whatever was put before it:
//     0x00  u16  global (file) checksum
//     0x02  12   the magic "ACROSS&DOWN\0"
//     0x0E  u16  CIB checksum (over the 8 header bytes at 0x2C..0x33)
//     0x10  4    masked low checksums (the "ICHEATED" low nibble, XOR-masked)
//     0x14  4    masked high checksums (the "ICHEATED" high nibble, XOR-masked)
//     0x18  4    version string, NUL-padded (e.g. "1.3\0"); from 2 the text is UTF-8
//     0x1E  u16  scrambled checksum (0 unless the solution is scrambled)
//     0x2C  u8   width  (columns)
//     0x2D  u8   height (rows)
//     0x2E  u16  clue count
//     0x30  u16  kind of puzzle: 0x0001 normal, 0x0401 diagramless
//     0x32  u16  the solution's state: 0 there, 2 not in the file, 4 locked
//   Then, contiguous:
//     width*height  solution grid bytes ('.' a block, a letter otherwise, '-' a missing answer)
//     width*height  player-state grid bytes
//     title, author, copyright, then one string per clue, then the notepad, each NUL-terminated
//   Then extra sections, each `NAME(4) len(u16) cksum(u16) data(len) NUL`:
//     GEXT  one markup byte per cell; the 0x80 bit marks a circled cell, 0x40 a letter given to the solver
//     GRBS  one byte per cell; 0 = not a rebus, k+1 = the answer at key k in RTBL
//     RTBL  the rebus table, "<key>:<answer>;" repeated
//     LTIM, RUSR  a solver's own clock and rebus entries
import { latin1, u16 } from "./bytes";

/** The magic at offset 0x02, NUL-terminated (11 characters and the NUL). */
export const MAGIC = latin1("ACROSS&DOWN\u0000");
export const MAGIC_AT = 0x02;
/** The fixed header; the grids and strings begin right after it. */
export const HEADER_LENGTH = 0x34;
export const DIAGRAMLESS = 0x0401;
export const NOT_PROVIDED = 0x0002;
/** A black square in the grids; the second only in a diagramless puzzle. */
export const BLOCK = ".";
export const DIAGRAMLESS_BLOCK = ":";
/** A missing answer in the solution, and an empty square in the player's grid. */
export const EMPTY = "-";
/** The GEXT bits of a circled square, and of one whose letter was there from the start. */
export const CIRCLED = 0x80;
export const GIVEN = 0x40;
/** Folded into the masked checksums. */
const CHECKSUM_MASK = "ICHEATED";
const NUL = Uint8Array.of(0);

/**
 * The format's own 16-bit checksum: for each byte, rotate the sum right by one and add the byte. Every
 * checksum is this one over other bytes.
 */
export function checksum(bytes: Uint8Array, seed = 0): number {
  let sum = seed & 0xffff;
  for (const byte of bytes) {
    sum = (sum >>> 1) | ((sum & 1) << 15);
    sum = (sum + byte) & 0xffff;
  }
  return sum;
}

export interface PuzText {
  /** Title, author, copyright. */
  readonly head: readonly Uint8Array[];
  readonly clues: readonly Uint8Array[];
  readonly notepad: Uint8Array;
}

/**
 * The text's checksum. Title, author, copyright and the notepad fold their bytes and a NUL, but only when
 * there are any; every clue folds its bytes without a NUL. The asymmetry is the format's. Files from before
 * version 1.3 leave the notepad out of it.
 */
function textChecksum(seed: number, text: PuzText, notepad: boolean): number {
  const foldWithNul = (sum: number, s: Uint8Array): number =>
    s.length === 0 ? sum : checksum(NUL, checksum(s, sum));
  let sum = text.head.reduce(foldWithNul, seed);
  for (const clue of text.clues) sum = checksum(clue, sum);
  return notepad ? foldWithNul(sum, text.notepad) : sum;
}

/** Everything the checksums are over. `counts` is the header's bytes from 0x2C. */
export interface Checked {
  readonly counts: Uint8Array;
  readonly solution: Uint8Array;
  readonly player: Uint8Array;
  readonly text: PuzText;
}

/**
 * The four groups of checksums a header has:
 *
 *   counts  the 8 header bytes at 0x2C, which the format calls CIB
 *   file    the counts', then the solution, the player's grid and the text, each seeded by the sum so far
 *   masked  four sums by themselves (counts, solution, player's grid, text) folded with "ICHEATED": the low
 *           byte of each at 0x10, the high byte at 0x14
 */
export function checksumsOf(
  { counts, solution, player, text }: Checked,
  notepad = true,
): {
  readonly file: number;
  readonly counts: number;
  readonly masked: Uint8Array;
} {
  const cib = checksum(counts);
  const grids = checksum(player, checksum(solution, cib));
  const sums = [
    cib,
    checksum(solution),
    checksum(player),
    textChecksum(0, text, notepad),
  ];
  return {
    file: textChecksum(grids, text, notepad),
    counts: cib,
    masked: Uint8Array.from(
      [...sums.map((sum) => sum & 0xff), ...sums.map((sum) => sum >> 8)],
      (byte, i) => byte ^ CHECKSUM_MASK.charCodeAt(i),
    ),
  };
}

/** Whether the header has the checksums of what comes after it. */
export const checksumsHold = (header: Uint8Array, checked: Checked): boolean =>
  [true, false].some((notepad) => {
    const sums = checksumsOf(checked, notepad);
    return (
      sums.counts === u16(header, 0x0e) &&
      sums.file === u16(header, 0x00) &&
      sums.masked.every((byte, i) => byte === header[0x10 + i])
    );
  });
