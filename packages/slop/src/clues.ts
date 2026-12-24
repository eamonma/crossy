// Steps 4 and 5: what the writers offer, and what is wrong with each clue. Two readers find faults: the
// Studio's own clue checks, and a model that sees the answers.
import { checkClues } from "@crossy/clues";
import type { ClueWarning } from "@crossy/clues";
import type { Definition } from "@crossy/definitions";
import { derive } from "@crossy/studio";
import { draftOf, withClues } from "./board";
import type { WordsPort } from "./ports";
import { isObject, listOf, textOf } from "./reply";
import type { Reply } from "./reply";
import type { Board, Choice } from "./work";

const LONGEST = 90;
/** A short form may end a clue, and its full stop is its own. */
const SHORT_FORM =
  /\b(abbr|agcy|assn|co|corp|dept|e\.g|etc|govt|inc|jr|org|sr|st|U\.S|yr|hr|wk)\.$/i;

/** Single quotation marks round more than a letter, which is what sets them apart from an apostrophe. */
const QUOTED = /(^|[\s(])'([^'\d](?:.*?[^\s])?)'(?=$|[\s),.;:?!])/g;

/** A clue as it is printed: one line, a capital first, no full stop, one length of blank. */
export function tidyClue(text: string): string {
  const quoted = text.includes('"')
    ? text
    : text.replace(QUOTED, (all, before: string, said: string) =>
        said.length > 1 ? `${before}"${said}"` : all,
      );
  const line = quoted.trim().replace(/\s+/g, " ").replace(/_+/g, "___");
  const stopped =
    /[^.]\.$/.test(line) && !SHORT_FORM.test(line)
      ? line.slice(0, -1).trim()
      : line;
  return stopped.replace(/^[a-z]/, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 32),
  );
}

const byId = <T extends { readonly id: string }>(
  rows: readonly T[],
): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const row of rows) out.set(row.id, [...(out.get(row.id) ?? []), row]);
  return out;
};

/** The clues in a writer's reply that are new, as choices numbered after the ones an entry has. */
export function readChoices(
  reply: Reply | null,
  board: Board,
  before: readonly Choice[],
): Choice[] {
  if (reply === null) return [];
  const had = byId(before);
  return board.entries.flatMap(({ id }) => {
    const offered = reply[id];
    const mine = had.get(id) ?? [];
    const from = Math.max(-1, ...mine.map((c) => c.rank)) + 1;
    const texts = (typeof offered === "string" ? [offered] : listOf(offered))
      .map((text) => tidyClue(textOf(text)))
      .filter((text) => text !== "" && !mine.some((c) => c.text === text));
    return [...new Set(texts)].map((text, i): Choice => ({
      key: `${id}.${from + i}`,
      id,
      text,
      rank: from + i,
      faults: null,
      doubts: 0,
      got: null,
    }));
  });
}

/** A warning that rules a clue out, in words for whoever writes the next one, or null for a small doubt. */
function faultOf(warning: ClueWarning): string | null | "doubt" {
  switch (warning.code) {
    case "containsAnswer":
      return `"${warning.word}" gives its own answer away`;
    case "namesAnswer":
      return warning.word.length < 4 || warning.part
        ? "doubt"
        : `"${warning.word}" is another answer on this board`;
    case "copiesDefinition":
      return (warning.count ?? 0) >= 4 ? "copies the dictionary" : "doubt";
    case "referenceMissing":
    case "referenceGone":
    case "referenceSelf":
      return "points at another clue";
    case "notPlural":
    case "notPast":
    case "abbreviation":
      return "doubt";
    default:
      return null;
  }
}

/** Words a clue is built from, found inside an answer by chance: "her" in FATHER, "one" in PHONE. */
const BUILDING = new Set(
  "THE AND FOR ARE HAS HAD HER HIS ITS WAS ANY ALL NOT BUT YOU ONE OUR CAN OUT OLD SAY SAYS".split(
    " ",
  ),
);
/** Two letters are found inside an answer by chance, but not these: REDO, OVERDO, FORGO. */
const SHORT_ROOT = /^(?:FOR|FORE|MIS|OUT|OVER|RE|UN|UNDER)(DO|GO)$/;

/** The word of a clue that its answer has inside it, or null: LIE in BELIE, FAR in AFAR. */
export function givenAway(letters: string, text: string): string | null {
  const root = SHORT_ROOT.exec(letters)?.[1];
  for (const word of text.toUpperCase().split(/[^A-Z]+/)) {
    if (word === root) return word;
    if (BUILDING.has(word)) continue;
    const one = word.length > 3 ? word.replace(/([^S])S$/, "$1") : word;
    for (const form of [word, one])
      if (
        form.length > 2 &&
        form.length < letters.length &&
        letters.includes(form)
      )
        return form;
  }
  return null;
}

/** What code alone can say of each choice, in the order given. */
export async function codeFaults(
  board: Board,
  choices: readonly Choice[],
  define: WordsPort["define"],
): Promise<{ faults: string[]; doubts: number }[]> {
  const known = new Map<string, Definition | null>(
    await Promise.all(
      board.entries.map(
        async ({ letters }) => [letters, await define(letters)] as const,
      ),
    ),
  );
  const plain = draftOf(board);
  const found = new Map<string, { faults: string[]; doubts: number }>();
  // One choice for each entry at a time, as a board would have.
  for (const rank of new Set(choices.map((c) => c.rank))) {
    const column = choices.filter((c) => c.rank === rank);
    const document = withClues(
      plain,
      board.entries,
      Object.fromEntries(column.map((c) => [c.id, c.text])),
    );
    const warnings = checkClues({
      entries: derive(document).entries,
      answers: document.answers,
      definitionOf: (letters) => known.get(letters),
      printedLines: () => 1,
    });
    board.entries.forEach(({ id, letters }, i) => {
      const choice = column.find((c) => c.id === id);
      if (choice === undefined) return;
      const said = warnings[i]!.map(faultOf);
      const faults = said.filter(
        (f): f is string => f !== null && f !== "doubt",
      );
      const inside = givenAway(letters, choice.text);
      if (inside !== null) faults.push(`"${inside}" is inside its own answer`);
      if (/\(\d[\d, -]*\)\s*$/.test(choice.text))
        faults.push("tells how many letters");
      if (/\b\d+[- ]?(across|down)\b/i.test(choice.text))
        faults.push("points at another clue");
      if (choice.text.length > LONGEST) faults.push("too long");
      found.set(choice.key, {
        faults: [...new Set(faults)],
        doubts: said.filter((f) => f === "doubt").length,
      });
    });
  }
  return choices.map(
    (c) => found.get(c.key) ?? { faults: ["not on the board"], doubts: 0 },
  );
}

/** The faults the checking model named, by choice. */
export function readFaults(
  reply: Reply | null,
  keys: readonly string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const mark = reply?.[key];
    const problem = textOf(isObject(mark) ? mark.p : mark);
    if (problem === "") continue;
    const note = isObject(mark) ? textOf(mark.n) : "";
    out[key] = note === "" ? problem : `${problem}: ${note}`;
  }
  return out;
}

/** The board's entries for each of `writers`, top to bottom, so a writer's own hang together. */
export function splitForWriters(board: Board, writers: number): string[][] {
  const middle = (cells: readonly number[]): number =>
    cells[Math.floor(cells.length / 2)]!;
  const down = [...board.entries].sort(
    (a, b) => middle(a.cells) - middle(b.cells),
  );
  const each = Math.ceil(down.length / writers);
  return Array.from({ length: writers }, (_, n) =>
    down.slice(n * each, (n + 1) * each).map((e) => e.id),
  ).filter((ids) => ids.length > 0);
}
