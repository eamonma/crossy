// What a file had that the Studio has no use for: taken in within a limit, carried in the document
// (`StudioDocument.kept`), and given back when an ipuz file is made again. Nothing here is ever shown. A part
// that goes with something in the puzzle is not given back once that has changed, as the specification asks
// ("Extensions"): a timer for another grid, or the address of another puzzle, would be wrong.
import type {
  Dir,
  KeptFields,
  KeptFile,
  StudioDocument,
} from "@crossy/protocol/studio";
import {
  fromAnswer,
  ipuzFields,
  LOOK_FIELD,
  toAnswer,
} from "@crossy/puzzle-files";
import type {
  FileEntry,
  FileExtension,
  FileKept,
  FileSquare,
  PuzzleFile,
} from "@crossy/puzzle-files";
import { fingerprint, isShallow, lettersOf, LIMITS } from "@crossy/studio";
import { nameOfSquare } from "./squares";

/** Fields of the format's own that are true only as long as others are. The rest stay, whatever is edited. */
const GOES_WITH: ReadonlyMap<string, string> = new Map([
  ["checksum", "solution"],
  ["charset", "solution"],
  ["saved", "dimensions,puzzle,solution"],
  ["zones", "dimensions,puzzle"],
  ["origin", "*"],
  ["uniqueid", "*"],
  ["url", "*"],
]);
/** The same of a clue's: where else the clue goes in the grid, by number. */
const CLUE_GOES_WITH_GRID = new Set([
  "numbers",
  "label",
  "continued",
  "references",
  "location",
]);

// ---------------------------------------------------------------- taking in

/** Something that could not be kept, by what somebody would miss. */
export type NotKept =
  | "marks"
  | "areas"
  | "pictures"
  | "sounds"
  | "difficulty"
  | "afterword"
  | "others";
const MISSED: ReadonlyMap<string, NotKept> = new Map([
  ["zones", "areas"],
  ["difficulty", "difficulty"],
  ["explanation", "afterword"],
  ["image", "pictures"],
  ["audio", "sounds"],
]);
/** What somebody misses without this field of a file. */
export const missedWithout = (field: string): NotKept =>
  MISSED.get(field) ?? "others";

/** One level for each thing that holds a part, from the document down to the part. */
const DEPTH = LIMITS.keptDepth - 4;
/** Room left for the punctuation around each part, and for `was`. */
const ROOM = LIMITS.kept * 0.9;
const AROUND = 100;

/** Takes parts in turn for as long as there is room, and tells each that there is none for. */
export class Keeper {
  private room = ROOM;
  constructor(private readonly tell: (what: NotKept) => void) {}

  takes(
    name: string,
    value: unknown,
    missed: NotKept = missedWithout(name),
  ): boolean {
    const size = isShallow(value, DEPTH)
      ? JSON.stringify(value).length + name.length + AROUND
      : Infinity;
    if (size > this.room) {
      this.tell(missed);
      return false;
    }
    this.room -= size;
    return true;
  }

  fields(all: Readonly<KeptFields>): KeptFields {
    return Object.fromEntries(
      Object.entries(all).filter(([name, value]) => this.takes(name, value)),
    );
  }
}

const hasAny = (part: object): boolean => Object.keys(part).length > 0;

/** What came in that is known by the document it went into. */
export interface FileParts {
  /** The answers of a square as the file has them, where they are not one answer of plain letters. */
  readonly written: ReadonlyMap<number, readonly string[]>;
  /** The kept fields of each clue, by its id. */
  readonly clues: ReadonlyMap<string, KeptFields>;
}

/** What of a file the document carries, or nothing where there is nothing. */
export function keepFile(
  file: PuzzleFile,
  { written, clues }: FileParts,
  tell: (what: NotKept) => void,
): KeptFile | undefined {
  const keeper = new Keeper(tell);
  const { fields = {}, squares, headings = {} } = file.kept ?? {};
  const marked = [...new Set([...(squares?.keys() ?? []), ...written.keys()])];
  const own = keeper.fields({
    ...fields,
    ...(file.publisher !== null && { publisher: file.publisher }),
  });
  const marks = Object.fromEntries(
    marked.flatMap((square) => {
      const ways = written.get(square);
      const said = {
        ...squares?.get(square),
        ...(ways !== undefined && { written: ways }),
      };
      return keeper.takes("", said, "marks")
        ? [
            [
              nameOfSquare(square, file.cols),
              { kind: file.squares[square]!.kind, ...said },
            ],
          ]
        : [];
    }),
  );
  const ofClues = Object.fromEntries(
    [...clues].flatMap(([id, said]) => {
      const kept = keeper.fields(said);
      return hasAny(kept) ? [[id, kept]] : [];
    }),
  );
  const extensions = Object.fromEntries(
    Object.entries(file.extensions ?? {})
      .filter(([name]) => name !== LOOK_FIELD)
      .filter(([name, one]) => keeper.takes(name, one))
      .map(([name, { value, goesWith }]) => [name, { value, goesWith }]),
  );
  const called = hasAny(headings) && keeper.takes("", headings) ? headings : {};
  const kept: KeptFile = {
    from: "ipuz",
    ...(hasAny(own) && { fields: own }),
    ...(hasAny(extensions) && { extensions }),
    ...(hasAny(marks) && { squares: marks }),
    ...(hasAny(ofClues) && { clues: ofClues }),
    ...(hasAny(called) && { headings: { ...called } }),
  };
  return Object.keys(kept).length === 1 ? undefined : kept;
}

// ---------------------------------------------------------------- giving back

/** Each field of the file this puzzle makes by itself, as a short string. */
export const printsOf = (file: PuzzleFile): Record<string, string> =>
  Object.fromEntries(
    Object.entries(ipuzFields(file)).map(([name, value]) => [
      name,
      fingerprint(value),
    ]),
  );

/** Whether everything a part goes with is as it was when the puzzle was opened. */
function stillHolds(goesWith: string, changed: ReadonlySet<string>): boolean {
  const names = goesWith
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return names.includes("*")
    ? changed.size === 0
    : !names.some((name) => changed.has(name));
}

/** The square as the file it came in had its answers, as long as it still has the letters of the first. */
function withWritten(square: FileSquare, written: unknown): FileSquare {
  if (square.kind !== "open" || !Array.isArray(written)) return square;
  const ways = written.filter((way) => typeof way === "string");
  const first = (ways[0] ?? "").split("/").find((way) => way.trim() !== "");
  return square.answers[0] !== undefined &&
    lettersOf(first ?? "") === fromAnswer(square.answers[0])
    ? { ...square, answers: ways.map(toAnswer) }
    : square;
}

/** The puzzle's file with what the file it was opened from had besides. */
export function withKept(
  file: PuzzleFile,
  { kept }: Pick<StudioDocument, "kept">,
  /** The id of the clue that an entry shows. */
  clueAt: (entry: {
    readonly dir: Dir;
    readonly number: number;
  }) => string | undefined,
): PuzzleFile {
  if (kept === undefined) return file;
  const { fields = {}, extensions = {}, clues = {}, was = {} } = kept;
  const now = printsOf(file);
  const changed = new Set(
    [...Object.keys(was), ...Object.keys(now)].filter(
      (name) => was[name] !== now[name],
    ),
  );
  const { publisher, ...own } = Object.fromEntries(
    Object.entries(fields).filter(([name]) =>
      stillHolds(GOES_WITH.get(name) ?? "", changed),
    ),
  );
  const isSameGrid = !changed.has("dimensions") && !changed.has("puzzle");
  const withClue =
    (dir: Dir) =>
    (entry: FileEntry): FileEntry => {
      const id = clueAt({ dir, number: entry.number });
      const said = Object.entries(clues[id ?? ""] ?? {}).filter(
        ([name]) => isSameGrid || !CLUE_GOES_WITH_GRID.has(name),
      );
      return said.length === 0
        ? entry
        : { ...entry, kept: Object.fromEntries(said) };
    };
  const squares = new Map(
    file.squares.flatMap((square, i) => {
      const said = kept.squares?.[nameOfSquare(i, file.cols)];
      // A mark goes with its square: once the square is black, or is not, it is another.
      return said !== undefined && said["kind"] === square.kind
        ? [[i, said] as const]
        : [];
    }),
  );
  return {
    ...file,
    squares: file.squares.map((square, i) =>
      withWritten(square, squares.get(i)?.["written"]),
    ),
    across: file.across.map(withClue("across")),
    down: file.down.map(withClue("down")),
    publisher: typeof publisher === "string" ? publisher : null,
    kept: {
      fields: own,
      squares,
      headings: (kept.headings ?? {}) as FileKept["headings"],
    },
    extensions: {
      ...(Object.fromEntries(
        Object.entries(extensions).filter(([, { goesWith }]) =>
          stillHolds(goesWith, changed),
        ),
      ) as Record<string, FileExtension>),
      ...file.extensions,
    },
  };
}
