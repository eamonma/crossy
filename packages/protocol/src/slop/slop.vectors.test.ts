// Runs every case of vectors/slop (PROTOCOL.md section 12e) against the functions beside this file. The
// vectors were written first and outrank them (CLAUDE.md). A `then` is exact, so each result is compared
// whole; vectors/slop/README.md says what a key left out of a case stands for.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { entriesOf } from "./grid";
import { levelFaults, measureBoard } from "./level";
import type { BoardMeasure, Got, LevelFault, MeasuredBoard } from "./level";
import { answersGiven, askedWords, linePasses } from "./words";
import type { AskedWords, SlopLine } from "./words";
import { askShown, joinSlop, linkShown, peopleShown, waitScreen } from "./wait";
import type {
  AskFacts,
  MakingFacts,
  SlopGameFacts,
  SlopJoin,
  SlopJoinFacts,
  SlopLinkFacts,
  WaitingPersonFacts,
  WaitScreen,
} from "./wait";
import type { SlopAskShown, SlopLevel, SlopLinkView, SlopPerson } from "./wire";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../vectors/slop",
);
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(folder, file), "utf-8")) as T;

interface Case<G, T> {
  readonly name: string;
  readonly given: G;
  readonly then: T;
}

/** Every case is a test, and none is skipped without a word: the count is pinned beside the call. */
function each<C extends { readonly name: string }>(
  title: string,
  cases: readonly C[],
  count: number,
  run: (c: C) => void,
): void {
  describe(title, () => {
    it(`has ${count} cases, each with its own name`, () => {
      expect(cases).toHaveLength(count);
      expect(new Set(cases.map((c) => c.name)).size).toBe(count);
    });
    for (const c of cases) it(c.name, () => run(c));
  });
}

it("reads every file of vectors/slop", () => {
  expect(readdirSync(folder).sort()).toEqual([
    "README.md",
    "level.json",
    "wait.json",
    "words.json",
  ]);
});

/** What a key left out stands for (README.md). */
const ASK: AskFacts = {
  size: 9,
  words: null,
  wordsPrivate: null,
  ended: null,
  ahead: 0,
};
const MAKING: Omit<MakingFacts, "state"> = {
  checked: false,
  namesSomeone: false,
  title: null,
  idea: null,
  turned: null,
  tries: [],
  mask: null,
  failed: null,
};
const SHOWN: Omit<SlopAskShown, "state"> = {
  why: null,
  ahead: 0,
  words: null,
  wordsPrivate: false,
  namesSomeone: false,
  title: null,
  idea: null,
  turned: null,
  tries: [],
  mask: null,
  entries: null,
};
const GAME: SlopGameFacts = {
  completedAt: null,
  abandonedAt: null,
  seated: false,
  barred: false,
};
type Making = Pick<MakingFacts, "state"> & Partial<MakingFacts>;
const making = (m: Making | undefined): MakingFacts | null =>
  m === undefined ? null : { ...MAKING, ...m };
const game = (g: Partial<SlopGameFacts> | undefined): SlopGameFacts | null =>
  g === undefined ? null : { ...GAME, ...g };

const wait = read<{
  ask: Case<
    {
      yours?: boolean;
      landed?: boolean;
      ask: Partial<AskFacts>;
      making?: Making;
    },
    Partial<SlopAskShown>
  >[];
  people: Case<
    {
      now: string;
      reader: string;
      askId?: string;
      mask?: string[];
      people: (Partial<WaitingPersonFacts> & { userId: string })[];
    },
    (Partial<SlopPerson> & { userId: string })[]
  >[];
  join: Case<
    Partial<Omit<SlopJoinFacts, "game">> & {
      now: string;
      game?: Partial<SlopGameFacts>;
    },
    SlopJoin
  >[];
  link: Case<
    {
      now: string;
      host: string | null;
      people: (string | null)[];
      endedAt?: string;
      closedAt?: string;
      ask: Partial<AskFacts>;
      making?: Making;
      game?: Partial<SlopGameFacts>;
    },
    Partial<SlopLinkView>
  >[];
  screen: Case<
    {
      yours?: boolean;
      gameId?: string;
      ask: Pick<SlopAskShown, "state"> & Partial<SlopAskShown>;
    },
    Partial<WaitScreen>
  >[];
}>("wait.json");

each("slop/wait.json: ask", wait.ask, 43, ({ given, then }) => {
  for (const key of Object.keys(then))
    expect({ state: "", ...SHOWN }).toHaveProperty(key);
  expect(
    askShown({ ...ASK, ...given.ask }, making(given.making), {
      yours: given.yours ?? false,
      landed: given.landed ?? false,
    }),
  ).toEqual({ ...SHOWN, ...then });
});

each("slop/wait.json: people", wait.people, 8, ({ given, then }) => {
  const people = given.people.map((p): WaitingPersonFacts => ({
    name: null,
    avatarUrl: null,
    joinedAt: given.now,
    seenAt: given.now,
    start: null,
    ...p,
  }));
  const at = {
    now: given.now,
    reader: given.reader,
    askId: given.askId ?? "a1",
    mask: given.mask ?? null,
  };
  const want = then.map((p) => ({
    name: null,
    avatarUrl: null,
    here: false,
    start: null,
    ...p,
  }));
  expect(peopleShown(people, at)).toEqual(want);
  expect(peopleShown([...people].reverse(), at)).toEqual(want);
});

each("slop/wait.json: join", wait.join, 18, ({ given, then }) => {
  expect(
    joinSlop({
      waiting: false,
      endedAt: null,
      closedAt: null,
      ...given,
      game: game(given.game),
    }),
  ).toEqual(then);
});

each("slop/wait.json: link", wait.link, 9, ({ given, then }) => {
  const facts: SlopLinkFacts = {
    endedAt: null,
    closedAt: null,
    ...given,
    ask: { ...ASK, ...given.ask },
    making: making(given.making),
    game: game(given.game),
  };
  expect(linkShown(facts)).toEqual({
    host: null,
    people: [],
    title: null,
    words: null,
    wordsPrivate: false,
    ...then,
  });
});

each("slop/wait.json: screen", wait.screen, 21, ({ given, then }) => {
  const shown = { ...SHOWN, ...given.ask };
  const screen = waitScreen(shown, given.gameId ?? null, given.yours ?? false);
  expect({ ...screen, may: [...screen.may].sort() }).toEqual({
    open: null,
    ...then,
    may: [...(then.may ?? [])].sort(),
  });
});

const words = read<{
  asked: Case<string, AskedWords>[];
  gives: Case<{ line: string; answers: string[] }, string[]>[];
  passes: Case<{ as: SlopLine; line: string; answers: string[] }, boolean>[];
}>("words.json");

each("slop/words.json: asked", words.asked, 19, ({ given, then }) => {
  expect(askedWords(given)).toEqual(then);
});
each("slop/words.json: gives", words.gives, 23, ({ given, then }) => {
  expect(answersGiven(given.line, given.answers)).toEqual(then);
});
each("slop/words.json: passes", words.passes, 15, ({ given, then }) => {
  expect(linePasses(given.as, given.line, given.answers)).toBe(then);
});

const GOT: Readonly<Record<string, Got>> = {
  o: "once",
  l: "letters",
  x: "hard",
};

each(
  "slop/level.json",
  read<
    (Case<
      { mask: string[]; across: string; down: string; names?: string[] },
      Record<SlopLevel, LevelFault[]>
    > & { measured: BoardMeasure })[]
  >("level.json"),
  13,
  ({ given, measured, then }) => {
    const entries = entriesOf(given.mask);
    const got = new Map<string, Got>();
    for (const [dir, all] of [
      ["A", given.across],
      ["D", given.down],
    ] as const) {
      const ids = entries.map((e) => e.id).filter((id) => id.endsWith(dir));
      expect(all).toHaveLength(ids.length);
      ids.forEach((id, i) => got.set(id, GOT[all[i]!]!));
    }
    const board: MeasuredBoard = {
      mask: given.mask,
      got,
      names: new Set(given.names),
    };
    const size = given.mask.length === 9 ? 9 : 15;
    expect(measureBoard(board, size)).toEqual(measured);
    expect(levelFaults(board, size)).toEqual(then);
  },
);
