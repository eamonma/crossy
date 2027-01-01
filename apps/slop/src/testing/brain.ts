// What a stand-in for the model says to each of the maker's calls. It reads what it was told, as the real
// one does, so it needs no script: it writes clues nobody would print, and gets a first choice at once, a
// second with half the letters and a third never, which makes a board of any level.
import type { ModelCall } from "@crossy/slop";

export type Said = { readonly system: string; readonly user: string };

/** Which call it is, by how its instructions open. */
export function taskOf({ system, user }: Said): ModelCall["task"] {
  const opens: readonly (readonly [string, ModelCall["task"]])[] = [
    ["A person typed a few words", "words"],
    ["You read the answers", "pick"],
    ["You write the clues for one", "write"],
    ["You write clues for an", "fix"],
    ["You check the clues", "verify"],
    ["You solve crossword clues one at a time, with no grid", "cold"],
    ["You solve crossword clues one at a time", "half"],
    ["A group of friends has just solved", "ideas"],
    ["You direct a crossword board", "stage"],
  ];
  const found = opens.find(([start]) => system.startsWith(start));
  if (found === undefined) throw new Error("a call nobody knows");
  return found[1] === "stage" && user.includes("YOU STAGED IT LIKE THIS")
    ? "again"
    : found[1];
}

export const TITLE = "Field Work";
/** Words with this in them are refused, as the real one refuses something hateful. */
export const REFUSED = "too unkind to print";
export const IDEA = "Everything here has mud on its boots.";
const THEME = [
  "scarecrow",
  "barn",
  "silo",
  "goat",
  "tractor",
  "hayloft",
  "farmhand",
  "cornfield",
  "pitchfork",
  "haystack",
  "rooster",
  "sundial",
  "orchard",
  "wheelbarrow",
  "farmers market",
  "county fair",
  "chicken coop",
  "milking stool",
  "weather vane",
  "vegetable patch",
];

/** An idea that says nothing of the board, and the two shows of it. They are told apart by where they turn to. */
const IDEA_FOR_AN_END = {
  name: "All Turn Round",
  because: "nothing in particular",
  happens: "Every letter turns round and back.",
  spells: "",
};
export const TURNS = { stage: 90, again: 180 } as const;
const showOf = (turn: number): object => ({
  props: [],
  events: [1, 2, 3, 4].map((at) => ({ at, for: 0.5, who: "letters", turn })),
  home: 5,
  still: 4.8,
});

export interface Brain {
  (said: Said): object;
}

export function openBrain(): Brain {
  /** Each clue written so far, and the answer it is for. */
  const answers = new Map<string, string>();
  let boards = 0;

  const write = (user: string, ranks: readonly number[]): object => {
    const board = (boards += 1);
    return Object.fromEntries(
      [...user.matchAll(/^(\d+[AD]) ([A-Z]+) \[/gm)].map(([, id, letters]) => [
        id,
        ranks.map((rank) => {
          const clue = `Xq${board}z${id!.toLowerCase()}n${rank}`;
          answers.set(clue, letters!);
          return clue;
        }),
      ]),
    );
  };
  const solve = (user: string, most: number): object =>
    Object.fromEntries(
      [...user.matchAll(/^(\d+)\. (Xq\w+n(\d+))/gm)].map(
        ([, n, clue, rank]) => [
          n,
          Number(rank) % 3 <= most ? answers.get(clue!) : "ZZZZ",
        ],
      ),
    );

  return (said) => {
    const { user } = said;
    switch (taskOf(said)) {
      case "words":
        if (user.includes(REFUSED)) return { verdict: "refuse" };
        return {
          verdict: "make",
          names: [],
          title: TITLE,
          idea: IDEA,
          turned: null,
          words: THEME.map((written) => ({ written })),
        };
      case "pick":
        return { bad: [], names: [] };
      case "write":
        return write(user, [0, 1, 2]);
      case "fix":
        return write(user, [3, 4, 5]);
      case "verify":
        return {};
      case "cold":
        return solve(user, 0);
      case "half":
        return solve(user, 1);
      case "ideas":
        return { payoffs: [IDEA_FOR_AN_END] };
      case "stage":
      case "again":
        return showOf(TURNS[taskOf(said) as keyof typeof TURNS]);
    }
  };
}
