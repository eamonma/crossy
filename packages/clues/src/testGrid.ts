// Entries from rows of letters, for tests and the lab. "#" is a black square, "." an empty one.
// The real ones come from the open puzzle.
import type { Answers, Clue, Dir, EntryView, TextPart } from "./model";

export function entriesOf(
  rows: readonly string[],
  answers: Answers = {},
): EntryView[] {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const at = (r: number, c: number): string => rows[r]?.[c] ?? "#";
  const found: { dir: Dir; row: number; col: number; number: number }[] = [];
  let number = 0;
  for (let r = 0; r < height; r += 1)
    for (let c = 0; c < width; c += 1) {
      if (at(r, c) === "#") continue;
      const across = at(r, c - 1) === "#" && at(r, c + 1) !== "#";
      const down = at(r - 1, c) === "#" && at(r + 1, c) !== "#";
      if (!across && !down) continue;
      number += 1;
      if (across) found.push({ dir: "across", row: r, col: c, number });
      if (down) found.push({ dir: "down", row: r, col: c, number });
    }
  found.sort((a, b) =>
    a.dir === b.dir ? a.number - b.number : a.dir === "across" ? -1 : 1,
  );
  const runs = found.map(({ dir, row, col }) => {
    const squares: number[] = [];
    let word = "";
    for (let r = row, c = col; at(r, c) !== "#";) {
      squares.push(r * width + c);
      word += at(r, c);
      if (dir === "across") c += 1;
      else r += 1;
    }
    return { squares, word };
  });
  return found.map((place, i) => {
    const { squares, word } = runs[i]!;
    const letters = word.includes(".") ? null : word;
    const record = letters === null ? undefined : answers[letters];
    return {
      ...place,
      squares,
      letters,
      pattern: word.replaceAll(".", "?"),
      crossings: squares.flatMap((square) => {
        const other = found.findIndex(
          (f, j) => f.dir !== place.dir && runs[j]!.squares.includes(square),
        );
        return other === -1 ? [] : [other];
      }),
      locked: false,
      themeEntry: record?.themeEntry === true,
      revealer: record?.revealer === true,
      clue: null,
      offers: [],
    };
  });
}

let nextId = 0;
export function clueOf(
  text: string | Clue["parts"],
  more: Partial<Clue> = {},
): Clue {
  nextId += 1;
  const parts: Clue["parts"] =
    typeof text === "string" ? [{ t: text } satisfies TextPart] : text;
  return { id: `c${nextId}`, parts, source: "maker", accepted: true, ...more };
}
