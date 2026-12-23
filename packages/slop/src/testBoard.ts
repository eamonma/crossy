// A board for tests. It was filled for them and is in no puzzle anyone will be given.
import type { Definition } from "@crossy/definitions";
import { readBoard } from "./board";
import type { Asked, Board, ThemeWord } from "./work";

export const ASKED: Asked = { words: "a quiet farm", size: 9, level: "easy" };

export const ROWS = [
  "BANG#AGEE",
  "ACAI#DOIT",
  "CRIB#BARN",
  "HERBALTEA",
  "###ECO###",
  "SCARECROW",
  "TONI#KALE",
  "UPON#EVAN",
  "DANG#RIFT",
];
export const THEME: readonly ThemeWord[] = [
  { written: "scarecrow", letters: "SCARECROW" },
  { written: "Barn", letters: "BARN" },
];

/** What a dictionary says of `letters`, as little of it as a test needs. */
export function meaning(
  letters: string,
  more: {
    headword?: string;
    names?: readonly string[];
    written?: string;
    caution?: Definition["caution"];
  } = {},
): Definition {
  const headword = more.headword ?? letters.toLowerCase();
  const onlyName = more.names !== undefined && more.headword === undefined;
  return {
    letters,
    groups: onlyName
      ? []
      : [
          {
            headword,
            kind: "noun",
            form: null,
            source: "wordnet",
            senses: [{ text: `what ${headword} is`, labels: [], cautions: [] }],
          },
        ],
    names: (more.names ?? []).map((text) => ({
      title: letters,
      text,
      item: "Q1",
    })),
    reading:
      more.written === undefined
        ? null
        : { text: more.written, from: "dictionary" },
    found: true,
    caution: more.caution ?? null,
  };
}

const NAMES: Readonly<Record<string, string>> = {
  AGEE: "American writer",
  TONI: "a first name",
  EVAN: "a first name",
  BACH: "German composer",
};

export const define = (letters: string): Promise<Definition | null> =>
  Promise.resolve(
    letters === "HERBALTEA"
      ? meaning(letters, { written: "herbal tea" })
      : letters in NAMES
        ? meaning(letters, { names: [NAMES[letters]!] })
        : meaning(letters),
  );

export const testBoard = (few: readonly string[] = []): Promise<Board> =>
  readBoard(ROWS, THEME, define, new Set(few));
