// .puz (Across Lite) translator (PROTOCOL.md section 12, "Puzzle files"; DESIGN.md section 7, D21). The
// envelope document is a STRING: standard base64 of the file's bytes. The base64 decode and the whole
// binary parse happen here, in the ACL, so the external format is parsed exactly once, at the boundary.
// Same contract as the other translators: a fixed documented check order, one named rejection with a
// stable code, and messages that never echo solution or file content (INV-6 discipline).
//
// The file is a stranger's. Every length and place in it is checked against the bytes there are before it
// is used, and its size is bounded before it is decoded.
//
// THE FILE FORMAT is well documented publicly; this parser follows the canonical Across Lite layout:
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
//     GEXT  one markup byte per cell; the 0x80 bit marks a circled cell
//     GRBS  one byte per cell; 0 = not a rebus, k+1 = the answer at key k in RTBL
//     RTBL  the rebus table, "<key>:<answer>;" repeated
//     LTIM, RUSR  a solver's own clock and rebus entries
//
// CHECKSUMS are verified, not merely parsed. A mismatch is a file that has changed since it was made. The
// algorithm is the format's own 16-bit rotate-and-add over specific byte ranges; the masked pair is that
// same primitive over four ranges, XOR-folded with the constant "ICHEATED".
//
// LOCKED puzzles are REJECTED, never unscrambled: an unscrambled parse would store ciphertext as the
// answers and every check would fail.
//
// REBUS is ACCEPTED: the Crossy model represents a multi-character cell natively (DESIGN.md section 5 D12),
// so a GRBS/RTBL rebus becomes multi-character solution cells under the shared cap (`REBUS_TOO_LONG`).
import { Buffer } from "node:buffer";
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import type { LeftOut, ServerPuzzle } from "@crossy/protocol";
import { Answers } from "./answers";
import {
  buildRunClue,
  checkDimensions,
  checkSolutionGrid,
  deriveWordRuns,
  holdsNoAnswers,
  reject,
} from "./ingest";
import type { IngestResult, PuzzleFeatures, RunClue } from "./ingest";
import { NOTHING_PRINTED } from "./printed";
import { readName, wordsOf } from "./prose";

/** Standard base64, optional padding. Stricter than a lenient decoder on purpose. */
const BASE64_SHAPE = /^[A-Za-z0-9+/]*={0,2}$/;
/** The header magic at offset 0x02, NUL-terminated (11 chars + the terminating NUL). */
const MAGIC = Buffer.from("ACROSS&DOWN\u0000", "latin1");
const MAGIC_AT = 0x02;
/** The fixed header length; the grids and strings begin immediately after it. */
const HEADER_LENGTH = 0x34;
const DIAGRAMLESS = 0x0401;
const NOT_PROVIDED = 0x0002;
/** Block cells in the solution grid; the second only in a diagramless puzzle. */
const BLOCK_TOKEN = ".";
const DIAGRAMLESS_BLOCK_TOKEN = ":";
/** A missing answer in the solution grid. */
const EMPTY_TOKEN = "-";
/** GEXT markup bit that marks a circled cell. */
const GEXT_CIRCLED = 0x80;
/** The XOR mask folded into the masked low/high checksums (the format's "ICHEATED"). */
const CHECKSUM_MASK = "ICHEATED";
const NUL = Buffer.from([0]);

const damaged = (message: string, clues?: number): IngestResult =>
  reject("FILE_DAMAGED", message, clues === undefined ? undefined : { clues });

/**
 * The `.puz` 16-bit checksum primitive: for each byte, rotate the running 16-bit accumulator
 * right by one (low bit wraps to bit 15) and add the byte, keeping 16 bits. This is the format's
 * own algorithm, shared by the CIB, global, and masked checksums; only the byte ranges differ.
 */
function checksumRegion(bytes: Buffer, seed = 0): number {
  let sum = seed & 0xffff;
  for (const b of bytes) {
    sum = (sum >>> 1) | ((sum & 1) << 15);
    sum = (sum + b) & 0xffff;
  }
  return sum;
}

/**
 * How a file's text is encoded. The format says UTF-8 from version 2 and Latin-1 before it. The programs
 * that write the older one put Windows-1252 in it, the same but for typographic marks where Latin-1 has
 * control characters. A version 2 file whose text is not UTF-8 is read as an older one.
 */
function decoderFor(file: Buffer): (bytes: Buffer) => string {
  const western = new TextDecoder("windows-1252");
  const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const isUtf8 = file[0x18]! >= 0x32 && file[0x18]! <= 0x39; // "2" to "9"
  return (bytes) => {
    if (isUtf8)
      try {
        return utf8.decode(bytes);
      } catch {
        // Not UTF-8 after all.
      }
    return western.decode(bytes);
  };
}

/** Decode the base64 envelope document to the raw file bytes, or the refusal. */
function decodeFile(document: unknown): Buffer | IngestResult {
  if (typeof document !== "string")
    return reject(
      "VALIDATION",
      "a puz document must be the base64 file string",
    );
  // Four characters hold three bytes, so this is known before anything is decoded.
  if (document.length > Math.ceil(PUZZLE_FILE_MAX_BYTES / 3) * 4)
    return reject("FILE_TOO_BIG", "the decoded file exceeds the size cap");
  if (
    !BASE64_SHAPE.test(document) ||
    document.replace(/=/g, "").length % 4 === 1
  )
    return reject("VALIDATION", "the document is not valid base64");
  return Buffer.from(document, "base64");
}

/** The NUL-terminated strings from `offset`: as many as there are of `count`, and where they end. */
function readStrings(
  buf: Buffer,
  offset: number,
  count: number,
): { readonly values: Buffer[]; readonly next: number } {
  const values: Buffer[] = [];
  let at = offset;
  while (values.length < count) {
    const end = buf.indexOf(0, at);
    if (end === -1) break;
    values.push(buf.subarray(at, end));
    at = end + 1;
  }
  return { values, next: at };
}

interface Text {
  /** Title, author, copyright. */
  readonly head: readonly Buffer[];
  readonly clues: readonly Buffer[];
  readonly notepad: Buffer;
}

/**
 * The text-section checksum. Title, author, copyright and the notepad fold their bytes PLUS a
 * terminating NUL, but ONLY when the string is non-empty; every clue folds its bytes WITHOUT a NUL. The
 * asymmetry is the format's. Files from before version 1.3 leave the notepad out of it.
 */
function textChecksum(seed: number, text: Text, notepad: boolean): number {
  const foldWithNul = (sum: number, s: Buffer): number =>
    s.length === 0 ? sum : checksumRegion(NUL, checksumRegion(s, sum));
  let sum = text.head.reduce(foldWithNul, seed);
  for (const clue of text.clues) sum = checksumRegion(clue, sum);
  return notepad ? foldWithNul(sum, text.notepad) : sum;
}

/**
 * Verify the four checksum groups the format defines, recomputing each over its byte range:
 *
 *   CIB     the 8 header bytes at 0x2C..0x33
 *   global  the CIB checksum, then the solution grid, the player grid, then the text section, each fold
 *           seeded by the running total
 *   masked  four partial checksums (CIB, solution, player grid, and the text section on a zero seed)
 *           XOR-folded with "ICHEATED": the low byte of each into 0x10, the high byte into 0x14
 */
function checksumsValid(
  buf: Buffer,
  solution: Buffer,
  player: Buffer,
  text: Text,
): boolean {
  const cib = checksumRegion(buf.subarray(0x2c, 0x34));
  if (cib !== buf.readUInt16LE(0x0e)) return false;
  const grids = checksumRegion(player, checksumRegion(solution, cib));
  return [true, false].some((notepad) => {
    if (textChecksum(grids, text, notepad) !== buf.readUInt16LE(0x00))
      return false;
    return [
      cib,
      checksumRegion(solution),
      checksumRegion(player),
      textChecksum(0, text, notepad),
    ].every(
      (sum, i) =>
        buf[0x10 + i] === ((sum & 0xff) ^ CHECKSUM_MASK.charCodeAt(i)) &&
        buf[0x14 + i] === ((sum >> 8) ^ CHECKSUM_MASK.charCodeAt(i + 4)),
    );
  });
}

/** The sections that say something about the puzzle. */
const READ_SECTIONS = ["GEXT", "GRBS", "RTBL"];

/**
 * The extra sections after the notepad, the first of each name. Null when one runs past the end of the
 * file, since what comes after it may be the rebus answers, when one that is read here is not what its
 * checksum says, and when a rebus has its squares and not its answers or the other way round. The bytes
 * after the last section are whatever a mail program or a download put there, unless a section is in them.
 */
function readExtras(buf: Buffer, start: number): Map<string, Buffer> | null {
  const extras = new Map<string, Buffer>();
  let at = start;
  while (at + 8 <= buf.length) {
    const name = buf.toString("latin1", at, at + 4);
    if (!/^[A-Z]{4}$/.test(name)) break;
    const end = at + 8 + buf.readUInt16LE(at + 4);
    if (end > buf.length) return null;
    const data = buf.subarray(at + 8, end);
    if (READ_SECTIONS.includes(name) && !extras.has(name)) {
      if (checksumRegion(data) !== buf.readUInt16LE(at + 6)) return null;
      extras.set(name, data);
    }
    at = end + 1; // the terminating NUL, which some writers leave off the last section
  }
  if (READ_SECTIONS.some((name) => buf.includes(name, at, "latin1")))
    return null;
  return extras.has("GRBS") === extras.has("RTBL") ? extras : null;
}

/** The RTBL table, `<key>:<answer>;` repeated, as a map from key to answer, or null when it is not one. */
function parseRebusTable(text: string): Map<number, string> | null {
  const table = new Map<number, string>();
  for (const entry of text.split(";")) {
    if (entry.replace(/\0/g, "").trim() === "") continue;
    const colon = entry.indexOf(":");
    const key = entry.slice(0, Math.max(colon, 0)).trim();
    if (!/^\d{1,3}$/.test(key)) return null;
    table.set(Number(key), entry.slice(colon + 1).replace(/\0/g, ""));
  }
  return table;
}

/**
 * Translate one base64-encoded `.puz` file into an internal `ServerPuzzle`, or reject it with a
 * single named code. The check order is fixed so the same bad file always yields the same code:
 *
 *  1. VALIDATION          the document is a base64 string (FILE_TOO_BIG past the size cap)
 *  2. VALIDATION          the magic is somewhere in it (FILE_DAMAGED when the header after it is short)
 *  3. FILE_DAMAGED        width and height are nonzero
 *  4. OVERSIZE_GRID       width or height exceeds 25 (shared cap; bounds all later per-cell work)
 *  5. PUZZLE_LOCKED       the answers are scrambled
 *  6. DIAGRAMLESS         the kind of puzzle, or its black squares, say so
 *  7. FILE_DAMAGED        the grids and all strings fit the file, with the whole clues there are
 *  8. FILE_DAMAGED        the four checksum groups all verify
 *  9. SOLUTION_MISSING    the file says it has no answers, or some square has none
 * 10. FILE_DAMAGED        the extra sections are whole and agree with the grid and each other
 * 11. DEGENERATE_GRID     zero playable cells (shared check)
 * 12. REBUS_TOO_LONG      a rebus answer exceeds 10 characters (shared check)
 * 13. UNSOLVABLE_CELL     a cell outside A-Z0-9 after ASCII-uppercasing (shared check, D12)
 * 14. CLUES_MISMATCH      the clue count does not match the grid's word runs; else ACCEPT
 *
 * A file that is locked, or of a kind Crossy does not play, is told so even when it is damaged too: a
 * whole copy of it would be no better. Solutions are ASCII-uppercased at materialization (INV-1).
 *
 * CLUE ORDERING: `.puz` stores clues in a single interleaved list, in ascending cell-number order
 * with across before down at each numbered cell. Numbering is derived from the grid geometry
 * (`deriveWordRuns`), then the list is dealt out to the derived runs in that exact order; the file
 * carries no per-clue number or direction.
 */
export function translatePuz(document: unknown): IngestResult {
  // 1.
  const file = decodeFile(document);
  if (!Buffer.isBuffer(file)) return file;

  // 2. Files from the web and from mail have been seen with other bytes before the header.
  const magicAt = file.indexOf(MAGIC, MAGIC_AT);
  if (magicAt === -1)
    return reject("VALIDATION", "not a puz file: missing header or magic");
  const buf = file.subarray(magicAt - MAGIC_AT);
  if (buf.length < HEADER_LENGTH)
    return damaged("the puz file is truncated in its header");

  // 3.
  const cols = buf[0x2c]!;
  const rows = buf[0x2d]!;
  if (rows === 0 || cols === 0)
    return damaged("the puz header declares a zero dimension");

  // 4.
  const oversize = checkDimensions(rows, cols);
  if (oversize !== null) return oversize;

  // 5.
  const state = buf.readUInt16LE(0x32);
  if ((state !== 0 && state !== NOT_PROVIDED) || buf.readUInt16LE(0x1e) !== 0)
    return reject("PUZZLE_LOCKED", "the puz solution is scrambled (locked)");

  // 6.
  const cellCount = rows * cols;
  const playerAt = HEADER_LENGTH + cellCount;
  const stringsAt = playerAt + cellCount;
  const solutionGrid = buf.subarray(HEADER_LENGTH, playerAt);
  if (
    buf.readUInt16LE(0x30) === DIAGRAMLESS ||
    solutionGrid.includes(DIAGRAMLESS_BLOCK_TOKEN)
  )
    return reject("DIAGRAMLESS", "diagramless puzzles are not supported");

  // 7.
  if (buf.length < stringsAt)
    return damaged("the puz file is truncated before its strings");
  const playerGrid = buf.subarray(playerAt, stringsAt);
  const clueCount = buf.readUInt16LE(0x2e);
  const head = readStrings(buf, stringsAt, 3);
  if (head.values.length < 3)
    return damaged("the puz file is truncated in its metadata strings");
  const clueList = readStrings(buf, head.next, clueCount);
  if (clueList.values.length < clueCount)
    return damaged(
      "the puz file is truncated in its clue list",
      clueList.values.length,
    );
  const notepad = readStrings(buf, clueList.next, 1);
  if (notepad.values.length < 1)
    return damaged("the puz file is truncated in its notepad");
  const text: Text = {
    head: head.values,
    clues: clueList.values,
    notepad: notepad.values[0]!,
  };

  // 8.
  if (!checksumsValid(buf, solutionGrid, playerGrid, text))
    return damaged("the puz file's checksums do not verify");

  // 9.
  if (state === NOT_PROVIDED || solutionGrid.includes(EMPTY_TOKEN))
    return reject("SOLUTION_MISSING", "the puz file has no complete solution");

  // 10.
  const extras = readExtras(buf, notepad.next);
  if (extras === null)
    return damaged("a puz extra section is corrupt or truncated");
  const gext = extras.get("GEXT");
  const grbs = extras.get("GRBS");
  for (const grid of [gext, grbs])
    if (grid !== undefined && grid.length !== cellCount)
      return damaged("a puz extra grid is not the size of the puzzle");
  const decode = decoderFor(buf);
  const rebusTable = parseRebusTable(decode(extras.get("RTBL") ?? NUL));
  if (rebusTable === null) return damaged("the puz rebus table is malformed");

  // Materialize blocks and the normalized (ASCII-uppercased, INV-1) solution grid. A GRBS entry at a
  // playable cell replaces the single grid letter with its full RTBL answer.
  const blocks: number[] = [];
  const circles: number[] = [];
  const answers = new Answers();
  let letters = false;
  for (let i = 0; i < cellCount; i += 1) {
    const letter = String.fromCharCode(solutionGrid[i]!);
    if (letter === BLOCK_TOKEN) {
      blocks.push(i);
      answers.block();
      continue;
    }
    if (((gext?.[i] ?? 0) & GEXT_CIRCLED) !== 0) circles.push(i);
    if (/[A-Za-z0-9]/.test(String.fromCharCode(playerGrid[i]!))) letters = true;
    const key = grbs?.[i] ?? 0;
    const answer = key === 0 ? letter : rebusTable.get(key - 1);
    if (answer === undefined)
      return damaged("a puz rebus cell has no answer in the table");
    answers.square([answer]);
  }
  const { solution } = answers;
  if (holdsNoAnswers(solution))
    return reject("SOLUTION_MISSING", "the puz file has no complete solution");

  // 11, 12, 13.
  const domain = checkSolutionGrid(solution);
  if (domain !== null) return domain;

  // 14. Each numbered start takes its across clue, if it has one, then its down clue.
  const runs = deriveWordRuns(rows, cols, (i) => solution[i] === null);
  if (clueCount !== runs.across.length + runs.down.length)
    return reject(
      "CLUES_MISMATCH",
      "the puz clue count does not match the grid's word runs",
    );
  const across: RunClue[] = [];
  const down: RunClue[] = [];
  [
    ...runs.across.map((run) => ({ run, to: across })),
    ...runs.down.map((run) => ({ run, to: down })),
  ]
    .sort((a, b) => a.run.number - b.run.number) // stable, so across stays before down
    .forEach(({ run, to }, i) =>
      to.push(buildRunClue(run.number, decode(text.clues[i]!), run.cells)),
    );

  const [title, author, copyright] = text.head.map(decode);
  const words = wordsOf(decode(text.notepad), copyright!);
  const puzzle: ServerPuzzle = {
    rows,
    cols,
    blocks,
    circles,
    clues: { across, down },
    ...words.fields,
    solution,
    ...answers.either,
  };
  const features: PuzzleFeatures = {
    rebus: solution.some((s) => s !== null && s.length > 1),
    circles: circles.length > 0,
    shadedCircles: false, // the format has no shade
  };
  const leftOut: LeftOut[] = [];
  if (letters) leftOut.push("letters");
  if (words.cut) leftOut.push("words");
  return {
    ok: true,
    puzzle,
    features,
    title: readName(title!),
    author: readName(author!),
    printed: NOTHING_PRINTED,
    leftOut,
  };
}
