// A board in an article, written as YAML: its rows, who is on it, and what it says. Places are an entry and
// a square of it, as a solver counts them: "7A 2" is the second square of 7 Across.
import { numberGrid } from "@crossy/engine";
import type { Direction, Structure } from "@crossy/engine";
import { parse } from "yaml";
import type { Board, Place } from "./article";

const FIELDS = [
  "shows",
  "rows",
  "you",
  "friends",
  "theme",
  "suggested",
  "wants",
  "says",
  "done",
];
const KINDS: readonly Board["shows"][] = ["room", "making", "try"];
const ROW = /^[A-Z0-9#.]+$/;
const ENTRY = /^(\d+)([AD])$/;
const PLACE = /^(\d+[AD]) (\d+)$/;
const LETTERS = /^[A-Z0-9]{1,10}$/;

/** Caught by parseBoard, as what the YAML parser throws is. */
const refuse = (why: string): never => {
  throw new Error(why);
};

/** The board, or why it cannot be drawn. */
export function parseBoard(
  source: string,
): { board: Board; refused: null } | { board: null; refused: string } {
  try {
    return { board: read(parse(source) as unknown), refused: null };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return { board: null, refused: error.message };
  }
}

function read(source: unknown): Board {
  const fields = mapping(source, "A board is a list of fields.");
  for (const field of Object.keys(fields))
    if (!FIELDS.includes(field)) refuse(`A board has no field ${field}.`);

  const shows =
    KINDS.find((kind) => kind === fields["shows"]) ??
    refuse(`shows is one of ${KINDS.join(", ")}.`);
  const says = sentence(fields["says"]) ?? refuse("says is missing.");
  const grid = gridOf(fields["rows"]);
  const { numbers } = grid;
  const place = (at: unknown) => placeOf(at, numbers);

  const wants = Object.fromEntries(
    Object.entries(mapping(fields["wants"] ?? {}, "wants is a mapping.")).map(
      ([at, letters]) => [
        place(at).square,
        typeof letters === "string" && LETTERS.test(letters)
          ? letters
          : refuse(`wants has capitals or digits at ${at}, up to ten.`),
      ],
    ),
  );
  const done = sentence(fields["done"]);
  const asks = Object.keys(wants).length > 0 && done !== null;
  if (shows === "try" && !asks)
    refuse("A board to try has wants, and done for when it is there.");
  if (shows !== "try" && (Object.keys(wants).length > 0 || done !== null))
    refuse("Only a board to try has wants and done.");

  return {
    shows,
    cols: grid.cols,
    rows: grid.rows,
    blocks: grid.blocks,
    letters: grid.letters,
    you: fields["you"] === undefined ? null : place(fields["you"]),
    friends: Object.fromEntries(
      Object.entries(
        mapping(fields["friends"] ?? {}, "friends is a mapping."),
      ).map(([name, at]) => [name, place(at)]),
    ),
    theme: squaresOf(fields["theme"], numbers),
    suggested: squaresOf(fields["suggested"], numbers),
    wants,
    says,
    done,
  };
}

function gridOf(source: unknown) {
  const rows = Array.isArray(source) ? source.map(String) : [];
  const cols = rows[0]?.length ?? 0;
  if (cols === 0 || rows.some((row) => row.length !== cols || !ROW.test(row)))
    refuse(
      "rows are of one length, in capitals and digits, with # for a black square and . for an empty one.",
    );
  const squares = [...rows.join("")];
  const blocks = squares.flatMap((is, at) => (is === "#" ? [at] : []));
  return {
    cols,
    rows: rows.length,
    blocks,
    letters: Object.fromEntries(
      squares.flatMap((is, at) => (is === "#" || is === "." ? [] : [[at, is]])),
    ) as Record<number, string>,
    numbers: numberGrid({ cols, rows: rows.length, blocks: new Set(blocks) }),
  };
}

function entryOf(
  name: string,
  numbers: Structure,
): { squares: readonly number[]; direction: Direction } {
  const [, number, way] = ENTRY.exec(name) ?? [];
  const direction = way === "A" ? "across" : "down";
  return (
    numbers[direction].find((entry) => entry.number === Number(number)) ??
    refuse(`There is no entry ${name}. Write one as 7A or 3D.`)
  );
}

function placeOf(at: unknown, numbers: Structure): Place {
  const [, name, nth] = PLACE.exec(String(at)) ?? [];
  if (name === undefined)
    return refuse(
      `${String(at)} is no place. Write an entry and a square of it, as 7A 2.`,
    );
  const { squares, direction } = entryOf(name, numbers);
  const square =
    squares[Number(nth) - 1] ??
    refuse(`${name} has ${squares.length} squares, so there is no ${nth}.`);
  return { square, direction };
}

function squaresOf(names: unknown, numbers: Structure): readonly number[] {
  if (names === undefined) return [];
  if (!Array.isArray(names)) return refuse("theme and suggested are lists.");
  const squares = names.flatMap(
    (name) => entryOf(String(name), numbers).squares,
  );
  return [...new Set(squares)].sort((a, b) => a - b);
}

function mapping(source: unknown, why: string): Record<string, unknown> {
  return typeof source === "object" && source !== null && !Array.isArray(source)
    ? (source as Record<string, unknown>)
    : refuse(why);
}

const sentence = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;
