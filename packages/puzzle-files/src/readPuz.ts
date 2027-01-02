// Reading a .puz (Across Lite) file, whose layout is in puzFormat.ts.
//
// The file is a stranger's. Every length and place in it is checked against the bytes there are before it
// is used, and its size is bounded before anything is read.
//
// CHECKSUMS are verified, not merely parsed: one that does not hold is a file that has changed since it was
// made.
//
// LOCKED puzzles are refused, never unlocked: read as they are, they would give scrambled letters for the
// answers and every check of them would fail.
import { PUZZLE_FILE_MAX_BYTES } from "@crossy/protocol";
import type { LeftOut } from "@crossy/protocol";
import { indexOfBytes, latin1, u16 } from "./bytes";
import { refusal, toAnswer } from "./file";
import type {
  FileEntry,
  FileRead,
  FileRefusal,
  FileSquare,
  Room,
} from "./file";
import { checkSides, entriesOf, holdsNoAnswers, isUnanswered } from "./grid";
import { wordsOf, readName } from "./prose";
import {
  BLOCK,
  checksum,
  checksumsHold,
  CIRCLED,
  DIAGRAMLESS,
  DIAGRAMLESS_BLOCK,
  EMPTY,
  GIVEN,
  HEADER_LENGTH,
  MAGIC,
  MAGIC_AT,
  NOT_PROVIDED,
} from "./puzFormat";

const damaged = (message: string, clues?: number): FileRefusal =>
  refusal("FILE_DAMAGED", message, clues === undefined ? undefined : { clues });

/**
 * How a file's text is encoded. The format says UTF-8 from version 2 and Latin-1 before it. The programs
 * that write the older one put Windows-1252 in it, the same but for typographic marks where Latin-1 has
 * control characters. A version 2 file whose text is not UTF-8 is read as an older one.
 */
function decoderFor(file: Uint8Array): (bytes: Uint8Array) => string {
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

/** The NUL-terminated strings from a place on: as many as there are of `count`, and where they end. */
function readStrings(
  file: Uint8Array,
  from: number,
  count: number,
): { readonly values: Uint8Array[]; readonly next: number } {
  const values: Uint8Array[] = [];
  let at = from;
  while (values.length < count) {
    const end = file.indexOf(0, at);
    if (end === -1) break;
    values.push(file.subarray(at, end));
    at = end + 1;
  }
  return { values, next: at };
}

/** The sections that say something about the puzzle. */
const READ_SECTIONS = ["GEXT", "GRBS", "RTBL"];

/**
 * The extra sections after the notepad, the first of each name. Null when one runs past the end of the
 * file, since what comes after it may be the rebus answers, when one that is read here is not what its
 * checksum says, and when a rebus has its squares and not its answers or the other way round. The bytes
 * after the last section are whatever a mail program or a download put there, unless a section is in them.
 */
function readExtras(
  file: Uint8Array,
  from: number,
): Map<string, Uint8Array> | null {
  const extras = new Map<string, Uint8Array>();
  let at = from;
  while (at + 8 <= file.length) {
    const name = String.fromCharCode(...file.subarray(at, at + 4));
    if (!/^[A-Z]{4}$/.test(name)) break;
    const end = at + 8 + u16(file, at + 4);
    if (end > file.length) return null;
    const data = file.subarray(at + 8, end);
    if (READ_SECTIONS.includes(name) && !extras.has(name)) {
      if (checksum(data) !== u16(file, at + 6)) return null;
      extras.set(name, data);
    }
    at = end + 1; // the terminating NUL, which some writers leave off the last section
  }
  if (READ_SECTIONS.some((name) => indexOfBytes(file, latin1(name), at) !== -1))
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
 * Read a file, or refuse it with one named code. The order is fixed, so the same bad file always gets the
 * same code:
 *
 *  1. FILE_TOO_BIG        over the size limit
 *  2. VALIDATION          the magic is nowhere in it (FILE_DAMAGED when the header after it is short)
 *  3. FILE_DAMAGED        it has no rows or no columns
 *  4. OVERSIZE_GRID       more of either than there is room for
 *  5. PUZZLE_LOCKED       the answers are scrambled
 *  6. DIAGRAMLESS         the kind of puzzle, or its black squares, say so
 *  7. FILE_DAMAGED        the grids and every string are in the file, with the whole clues there are
 *  8. FILE_DAMAGED        the checksums hold
 *  9. SOLUTION_MISSING    the file says it has no answers, or some square has none and there is no room
 *                         for that
 * 10. FILE_DAMAGED        the extra sections are whole and agree with the grid and each other
 * 11. SOLUTION_MISSING    every answer is a filler; then whatever the room says of the squares
 * 12. CLUES_MISMATCH      there is not one clue for each entry of the grid
 *
 * A file that is locked, or of a kind Crossy does not play, is told so even when it is damaged too: a whole
 * copy of it would be no better.
 *
 * The clues are one list, in the order of their numbers with across before down at each. The file has no
 * number and no direction for any, so the list is dealt out to the entries of the grid in that order.
 */
export function readPuz(whole: Uint8Array, room: Room): FileRead {
  // 1.
  if (whole.length > PUZZLE_FILE_MAX_BYTES)
    return refusal("FILE_TOO_BIG", "the file exceeds the size cap");

  // 2. Files from the web and from mail have been seen with other bytes before the header.
  const magicAt = indexOfBytes(whole, MAGIC, MAGIC_AT);
  if (magicAt === -1)
    return refusal("VALIDATION", "not a puz file: missing header or magic");
  const file = whole.subarray(magicAt - MAGIC_AT);
  if (file.length < HEADER_LENGTH)
    return damaged("the puz file is truncated in its header");

  // 3.
  const cols = file[0x2c]!;
  const rows = file[0x2d]!;
  if (rows === 0 || cols === 0)
    return damaged("the puz header declares a zero dimension");

  // 4.
  const oversize = checkSides(rows, cols, room.maxSide);
  if (oversize !== null) return oversize;

  // 5.
  const state = u16(file, 0x32);
  if ((state !== 0 && state !== NOT_PROVIDED) || u16(file, 0x1e) !== 0)
    return refusal("PUZZLE_LOCKED", "the puz solution is scrambled (locked)");

  // 6.
  const count = rows * cols;
  const playerAt = HEADER_LENGTH + count;
  const stringsAt = playerAt + count;
  const solution = file.subarray(HEADER_LENGTH, playerAt);
  if (
    u16(file, 0x30) === DIAGRAMLESS ||
    solution.includes(DIAGRAMLESS_BLOCK.charCodeAt(0))
  )
    return refusal("DIAGRAMLESS", "diagramless puzzles are not supported");

  // 7.
  if (file.length < stringsAt)
    return damaged("the puz file is truncated before its strings");
  const player = file.subarray(playerAt, stringsAt);
  const clueCount = u16(file, 0x2e);
  const head = readStrings(file, stringsAt, 3);
  if (head.values.length < 3)
    return damaged("the puz file is truncated in its metadata strings");
  const clues = readStrings(file, head.next, clueCount);
  if (clues.values.length < clueCount)
    return damaged(
      "the puz file is truncated in its clue list",
      clues.values.length,
    );
  const notepad = readStrings(file, clues.next, 1);
  if (notepad.values.length < 1)
    return damaged("the puz file is truncated in its notepad");
  const text = {
    head: head.values,
    clues: clues.values,
    notepad: notepad.values[0]!,
  };

  // 8.
  const counts = file.subarray(0x2c, HEADER_LENGTH);
  if (!checksumsHold(file, { counts, solution, player, text }))
    return damaged("the puz file's checksums do not verify");

  // 9.
  if (
    state === NOT_PROVIDED ||
    (!room.emptySquares && solution.includes(EMPTY.charCodeAt(0)))
  )
    return refusal("SOLUTION_MISSING", "the puz file has no complete solution");

  // 10. A GRBS entry at an open square replaces the one letter with the whole answer at its key.
  const extras = readExtras(file, notepad.next);
  if (extras === null)
    return damaged("a puz extra section is corrupt or truncated");
  const gext = extras.get("GEXT");
  const grbs = extras.get("GRBS");
  for (const grid of [gext, grbs])
    if (grid !== undefined && grid.length !== count)
      return damaged("a puz extra grid is not the size of the puzzle");
  const decode = decoderFor(file);
  const rebuses = parseRebusTable(
    decode(extras.get("RTBL") ?? new Uint8Array()),
  );
  if (rebuses === null) return damaged("the puz rebus table is malformed");
  const squares: FileSquare[] = [];
  const beyond = new Set<LeftOut>();
  for (let i = 0; i < count; i += 1) {
    const letter = String.fromCharCode(solution[i]!);
    if (letter === BLOCK) {
      squares.push({ kind: "block" });
      continue;
    }
    const key = grbs?.[i] ?? 0;
    const answer = key === 0 ? letter : rebuses.get(key - 1);
    if (answer === undefined)
      return damaged("a puz rebus cell has no answer in the table");
    const marks = gext?.[i] ?? 0;
    const shown = String.fromCharCode(player[i]!);
    const given = (marks & GIVEN) !== 0 && shown === letter;
    if (!given && /[A-Za-z0-9]/.test(shown)) beyond.add("letters");
    squares.push({
      kind: "open",
      answers: answer === EMPTY ? [] : [toAnswer(answer)],
      ...((marks & CIRCLED) !== 0 && { circle: true }),
      ...(given && { given }),
    });
  }

  // 11.
  if (isUnanswered(squares) || holdsNoAnswers(squares))
    return refusal("SOLUTION_MISSING", "the puz file has no complete solution");
  const refused = room.refuses(squares);
  if (refused !== null) return refused;

  // 12. Each numbered start takes its across clue, if it has one, then its down clue.
  const entries = entriesOf(rows, cols, squares);
  if (clueCount !== entries.across.length + entries.down.length)
    return refusal(
      "CLUES_MISMATCH",
      "the puz clue count does not match the grid's word runs",
    );
  const given = new Map(
    [...entries.across, ...entries.down]
      .sort((a, b) => a.number - b.number) // stable, so across stays before down
      .map((entry, i) => [entry, decode(text.clues[i]!)]),
  );
  const withClues = (list: typeof entries.across): FileEntry[] =>
    list.map((entry) => ({
      number: entry.number,
      squares: entry.squares,
      clue: given.get(entry)!,
    }));

  const [title, author, copyright] = text.head.map(decode);
  const words = wordsOf(decode(text.notepad), copyright!);
  if (words.cut) beyond.add("words");
  return {
    ok: true,
    file: {
      rows,
      cols,
      squares,
      across: withClues(entries.across),
      down: withClues(entries.down),
      showsEnumerations: false,
      title: readName(title!),
      author: readName(author!),
      copyright: words.fields.copyright ?? null,
      note: words.fields.note ?? null,
      publisher: null,
      editor: null,
      date: null,
      beyond,
    },
  };
}
