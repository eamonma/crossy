// The clues of an ipuz file, each given to its entry of the grid.
import type { Entry } from "@crossy/engine";
import { asciiUppercase } from "@crossy/protocol";
import type { LeftOut } from "@crossy/protocol";
import { toAnswer } from "./file";
import type { FileEntry } from "./file";
import {
  asText,
  isObject,
  isPositiveInt,
  isSet,
  labelOf,
  others,
  refuse,
} from "./ipuzJson";
import type { Json } from "./ipuzJson";
import { readNote } from "./prose";

type Axis = "across" | "down";
const AXES: ReadonlyMap<string, Axis> = new Map([
  ["ACROSS", "across"],
  ["DOWN", "down"],
]);

/** One clue as the file has it, before it has found its answer. */
interface FileClue {
  readonly says: Omit<FileEntry, "number" | "squares">;
  readonly label: string;
  /** Its first square, where the file says which squares are its own. */
  readonly at: number | null;
}

function readClue(raw: unknown, cols: number, beyond: Set<LeftOut>): FileClue {
  if (typeof raw === "string")
    return { label: "", at: null, says: { clue: raw } };
  if (Array.isArray(raw))
    return { label: labelOf(raw[0]), at: null, says: { clue: asText(raw[1]) } };
  if (!isObject(raw)) return refuse("CLUES_MISMATCH", "a clue is no clue");
  if (isSet(raw["image"])) beyond.add("pictures");
  if (isSet(raw["audio"])) beyond.add("sounds");
  const enumeration = labelOf(raw["enumeration"]).trim();
  const answer = labelOf(raw["answer"]).trim();
  const explanation = readNote(asText(raw["explanation"])).text;
  const kept = others(raw, [
    "number",
    "clue",
    "cells",
    "enumeration",
    "answer",
    "explanation",
  ]);
  const [first] = Array.isArray(raw["cells"])
    ? (raw["cells"] as unknown[])
    : [];
  const [x, y] = Array.isArray(first) ? (first as unknown[]) : [];
  return {
    label: labelOf(raw["number"]),
    at:
      isPositiveInt(x) && isPositiveInt(y) && x <= cols
        ? (y - 1) * cols + (x - 1)
        : null,
    says: {
      clue: asText(raw["clue"]),
      ...(enumeration !== "" && { enumeration }),
      ...(answer !== "" && { answer: toAnswer(answer) }),
      ...(explanation !== null && { explanation: toAnswer(explanation) }),
      ...(Object.keys(kept).length > 0 && { kept }),
    },
  };
}

/** The clue lists of the two directions. A list may carry a heading of its own, `Across:Horizontal`. */
export function readClueLists(file: Json, cols: number, beyond: Set<LeftOut>) {
  const lists: Record<Axis, FileClue[]> = { across: [], down: [] };
  const headings: { across?: string; down?: string } = {};
  const clues = file["clues"];
  if (!isObject(clues))
    return refuse("CLUES_MISMATCH", "the file has no clues");
  for (const [name, list] of Object.entries(clues)) {
    if (!Array.isArray(list)) continue;
    const [direction = "", called] = name.split(/:(.*)/s);
    const axis = AXES.get(asciiUppercase(direction.trim()));
    if (axis !== undefined && called !== undefined) headings[axis] = called;
    if (list.length === 0) continue;
    if (axis === undefined)
      return refuse("NOT_A_CROSSWORD", "a clue list runs in no direction", {
        kind: "other",
      });
    for (const raw of list as unknown[])
      lists[axis].push(readClue(raw, cols, beyond));
  }
  return { ...lists, headings };
}

/**
 * Give each word of one direction its clue. A clue finds its word by the square it names, or by the number
 * the file prints in the word's first square. A list in which no clue has either is in the grid's order.
 */
export function dealClues(
  entries: readonly Entry[],
  clues: readonly FileClue[],
  printedAt: (square: number) => string,
): FileEntry[] {
  const bare = clues.every((clue) => clue.at === null && clue.label === "");
  const byStart = new Map(entries.map((one) => [one.squares[0]!, one]));
  const byLabel = new Map(
    entries.map((one) => [printedAt(one.squares[0]!), one]),
  );
  const found = new Map<Entry, FileClue>();
  clues.forEach((clue, i) => {
    const entry = bare
      ? entries[i]
      : clue.at !== null
        ? byStart.get(clue.at)
        : byLabel.get(clue.label);
    if (entry === undefined)
      return refuse("CLUES_MISMATCH", "a clue has no answer in the grid");
    if (found.has(entry))
      return refuse("AMBIGUOUS_SOLUTION", "an answer has more than one clue");
    found.set(entry, clue);
  });
  if (found.size !== entries.length)
    refuse("CLUES_MISMATCH", "an answer in the grid has no clue");
  return entries.map((entry) => ({
    number: entry.number,
    squares: entry.squares,
    ...found.get(entry)!.says,
  }));
}
