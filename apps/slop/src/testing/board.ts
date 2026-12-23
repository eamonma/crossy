// A filled board for suites that build none, and the little of a dictionary it needs. It is in no puzzle
// anyone will be given.
import type { GridPort, WordsPort } from "@crossy/slop";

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
export const MASK = ROWS.map((row) => row.replace(/[A-Z]/g, "."));
const acrossAndDown = [
  ...ROWS,
  ...[...ROWS[0]!].map((_, c) => ROWS.map((row) => row[c]).join("")),
];
/** Of more than three letters, since any id has some answer of three in it by chance. */
export const ANSWERS = acrossAndDown
  .flatMap((line) => line.split("#"))
  .filter((word) => word.length > 3);

/** The same grids each time, and each one heard of as it is found. */
export const grids: GridPort = {
  build: (_, tried) => {
    for (let i = 0; i < 3; i += 1) tried?.(ROWS);
    return Promise.resolve([0, 1, 2].map(() => ({ set: 0, rows: ROWS })));
  },
};

const NAMES = ["AGEE", "TONI", "EVAN", "BACH"];
export const words: WordsPort = {
  scoreOf: () => 80,
  define: (letters) => {
    const isName = NAMES.includes(letters);
    const headword = letters.toLowerCase();
    return Promise.resolve({
      letters,
      groups: isName
        ? []
        : [
            {
              headword,
              kind: "noun",
              form: null,
              source: "wordnet",
              senses: [
                { text: `what ${headword} is`, labels: [], cautions: [] },
              ],
            },
          ],
      names: isName ? [{ title: letters, text: "a name", item: "Q1" }] : [],
      reading: null,
      found: true,
      caution: null,
    });
  },
};
