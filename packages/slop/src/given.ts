// What no line that people read may say: an answer, or a name that the words are kept for.
import { spell } from "@crossy/definitions";
import type { Work } from "./work";

/** A name, and each part of it long enough to be somebody. */
const partsOf = (name: string): string[] => [
  spell(name),
  ...name
    .split(/\s+/)
    .map(spell)
    .filter((part) => part.length > 3),
];

/** In squares' letters, for `linePasses`. */
export const unsaid = ({
  reading,
  board,
}: Pick<Work, "reading" | "board">): readonly string[] => [
  ...(reading?.words ?? []).map((word) => word.letters),
  ...(reading?.names ?? []).flatMap(partsOf),
  // A line of ordinary words has some answer of three letters in it by accident.
  ...(board?.entries ?? [])
    .map((entry) => entry.letters)
    .filter((letters) => letters.length > 3),
];
