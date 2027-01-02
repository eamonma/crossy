// The grid of an ipuz file: what is in each square of its `puzzle` and of its `solution`.
import { asciiUppercase } from "@crossy/protocol";
import type { LeftOut } from "@crossy/protocol";
import { toAnswer } from "./file";
import type { Fields, FileOpenSquare, FileSquare, Room } from "./file";
import { isObject, isSet, labelOf, others, readGrid, refuse } from "./ipuzJson";
import type { Json } from "./ipuzJson";

/** The fields of a style that Crossy shows. The rest are marks. */
const SHOWN = new Set(["named", "shapebg", "color", "highlight", "barred"]);
const isWhite = (colour: string): boolean =>
  /^#?f{3}(?:f{3})?$/i.test(colour) || asciiUppercase(colour) === "WHITE";
/** A square's style, by itself or by a name the file gives styles. */
function styleOf(cell: Json, styles: Json): Json {
  const own = cell["style"];
  const named = isObject(own) ? own["named"] : own;
  const shared =
    typeof named === "string" && Object.hasOwn(styles, named)
      ? styles[named]
      : undefined;
  return {
    ...(isObject(shared) ? shared : {}),
    ...(isObject(own) ? own : {}),
  };
}

/** What of a square's style is not in the square that was read from it. */
function keptStyle(style: Json, styles: Json, shade: string | undefined): Json {
  const { shapebg, highlight, named } = style;
  return {
    ...others(style, [...SHOWN]),
    ...(isSet(shapebg) && shapebg !== "circle" && { shapebg }),
    ...(highlight === true && shade !== "highlight" && { highlight }),
    // The name of a style of the file's is not needed once the style is the square's own.
    ...(isSet(named) &&
      !(typeof named === "string" && Object.hasOwn(styles, named)) && {
        named,
      }),
  };
}

/**
 * One square's answers, none when the file has none there. A list is "multiple values, all apply in all
 * directions" (the format's own words): the square is right with each. A value for each direction is
 * another thing. Neither is right for the square, and Crossy has one letter there for both words.
 */
function answersAt(raw: unknown, empty: string, block: string): string[] {
  const value = isObject(raw) && "value" in raw ? raw["value"] : raw;
  // A file's lists go no deeper than one.
  const values = Array.isArray(value) ? (value as unknown[]) : [value];
  return values.flatMap((one) => {
    if (isObject(one) && ("Across" in one || "Down" in one)) {
      const across = labelOf(one["Across"]).trim();
      if (across === "" || across !== labelOf(one["Down"]).trim())
        refuse("AMBIGUOUS_SOLUTION", "a square has more than one answer");
      return [across];
    }
    const answer = answerAt(
      isObject(one) && "value" in one ? one["value"] : one,
      empty,
      block,
    );
    return answer === null ? [] : [answer];
  });
}

/** One value as an answer, or null when it is the file's way to say that there is none. */
function answerAt(value: unknown, empty: string, block: string): string | null {
  const answer = labelOf(value).trim();
  // Zero is the format's own mark for an empty square, and also a digit somebody can type.
  return answer === "" ||
    answer === block ||
    (typeof value === "string"
      ? answer === empty && empty !== "0"
      : value === 0)
    ? null
    : answer;
}

export interface IpuzGrid {
  readonly squares: readonly FileSquare[];
  /** What the file prints in each square, "" for nothing. */
  readonly labels: readonly string[];
  readonly kept: ReadonlyMap<number, Fields>;
}

/** One square of `puzzle`, before its answer is known. */
interface Drawn {
  readonly label: string;
  readonly square:
    | Exclude<FileSquare, FileOpenSquare>
    | Pick<FileOpenSquare, "kind" | "circle" | "shade">;
  /** The sides that have a bar, as letters of `TRBL`, or `?` for a bar on a side that cannot be read. */
  readonly bars: string;
  /** What is shown in the square from the start: the file's word, and as letters. */
  readonly value: unknown;
  readonly shown: string;
  readonly kept: Json;
}

const UNDRAWN = { label: "", bars: "", value: undefined, shown: "", kept: {} };

function readDrawn(
  raw: unknown,
  { block, empty, styles }: Marks,
  beyond: Set<LeftOut>,
): Drawn {
  if (raw === null) return { ...UNDRAWN, square: { kind: "void" } };
  const cell = isObject(raw) ? raw : { cell: raw };
  const label = labelOf(cell["cell"]);
  const style = styleOf(cell, styles);
  if (Object.keys(style).some((key) => !SHOWN.has(key) && isSet(style[key])))
    beyond.add("marks");
  const colour = labelOf(style["color"]);
  const shade =
    colour !== "" && !isWhite(colour)
      ? asciiUppercase(colour)
      : style["highlight"] === true
        ? "highlight"
        : undefined;
  const marks = keptStyle(style, styles, shade);
  const drawn = {
    bars: isSet(style["barred"])
      ? asciiUppercase(labelOf(style["barred"])) || "?"
      : "",
    value: cell["value"],
    shown: labelOf(cell["value"]),
    kept: {
      ...others(cell, ["cell", "style", "value"]),
      ...(Object.keys(marks).length > 0 && { style: marks }),
    },
  };
  if (label === block)
    return { ...drawn, label: "", square: { kind: "block" } };
  const shape = style["shapebg"];
  if (isSet(shape) && shape !== "circle") beyond.add("marks");
  return {
    ...drawn,
    label: label === empty || label === "0" ? "" : label,
    square: {
      kind: "open",
      ...(isSet(shape) && { circle: true }),
      ...(shade !== undefined && { shade }),
    },
  };
}

/** How this file writes a black square and an empty one, and the styles it gives names. */
interface Marks {
  readonly block: string;
  readonly empty: string;
  readonly styles: Json;
}

export function readIpuzGrid(
  file: Json,
  rows: number,
  cols: number,
  room: Room,
  beyond: Set<LeftOut>,
): IpuzGrid {
  const grid =
    readGrid(file["puzzle"], rows, cols) ??
    refuse("FILE_DAMAGED", "the ipuz grid is not the size it says");
  const marks: Marks = {
    block: labelOf(file["block"]) || "#",
    empty: labelOf(file["empty"]) || "0",
    styles: isObject(file["styles"]) ? file["styles"] : {},
  };
  const drawn = grid.map((raw) => {
    const one = readDrawn(raw, marks, beyond);
    if (one.bars !== "" && !room.bars)
      refuse("BARRED_GRID", "barred puzzles are not supported");
    return one;
  });

  const solution =
    readGrid(file["solution"], rows, cols) ??
    refuse("SOLUTION_MISSING", "the ipuz file has no solution");
  const kept = new Map<number, Fields>();
  const hasBar = (i: number, side: string): boolean =>
    drawn[i]?.bars.includes(side) === true;
  const squares = drawn.map((one, i): FileSquare => {
    const raw = solution[i];
    const answer = isObject(raw)
      ? others(raw, ["value", "Across", "Down"])
      : {};
    const keeps = {
      ...(Object.keys(one.kept).length > 0 && { cell: one.kept }),
      ...(Object.keys(answer).length > 0 && { solution: answer }),
    };
    if (Object.keys(keeps).length > 0) kept.set(i, keeps);
    if (one.square.kind !== "open") return one.square;
    const answers = answersAt(raw, marks.empty, marks.block);
    if (answers.length === 0 && !room.emptySquares)
      refuse("SOLUTION_MISSING", "the ipuz file has no complete solution");
    const given = one.shown !== "" && one.shown === answers[0];
    if (!given && isSet(one.value) && one.shown !== marks.empty)
      beyond.add("letters");
    // A bar stands between two squares, and either of them may say so.
    const right = hasBar(i, "R") || (i % cols < cols - 1 && hasBar(i + 1, "L"));
    const below = hasBar(i, "B") || hasBar(i + cols, "T");
    return {
      ...one.square,
      answers: answers.map(toAnswer),
      ...(given && { given }),
      ...(right && { barRight: true }),
      ...(below && { barBelow: true }),
    };
  });
  return { squares, labels: drawn.map(({ label }) => label), kept };
}
