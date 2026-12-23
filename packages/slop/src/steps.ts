// The seven steps of design/slop/ARCHITECTURE.md section 2. Each takes the work as it was saved and gives
// back what to save. A step that is started again from the same work does the same thing.
import { linePasses } from "@crossy/protocol";
import type { SlopSize } from "@crossy/protocol";
import { finished, isNameOnly, lettersIn, readBoard } from "./board";
import { Halt, halt } from "./halt";
import type { Caller } from "./caller";
import { chooseClues, turnJobs } from "./choose";
import { codeFaults, readChoices, readFaults, splitForWriters } from "./clues";
import { answersIn, gridValue, maskOf, putsInWords } from "./grids";
import { planBoard } from "./jobs";
import { batches, coldLines, gotOf, halfLines, readAnswers } from "./measure";
import type { Measured } from "./measure";
import type { Tools } from "./ports";
import {
  COLD,
  FIX,
  fixUser,
  HALF,
  PICK,
  pickUser,
  VERIFY,
  wordsSystem,
  wordsUser,
  writeSystem,
  writeUser,
} from "./prompts";
import { isObject, listOf, textOf } from "./reply";
import type {
  Asked,
  Choice,
  FoundGrid,
  Job,
  SentBack,
  Step,
  Work,
} from "./work";
import { ran } from "./work";
import { chooseSets, keptOut, readWords } from "./words";

export type RunStep = (
  asked: Asked,
  work: Work,
  tools: Tools & { readonly call: Caller },
) => Promise<Partial<Work> | Halt>;

const ROUNDS = 2;

const words: RunStep = async (asked, work, { call, words: store }) => {
  const reply = await call({
    task: "words",
    model: "main",
    effort: "medium",
    system: wordsSystem(asked.size),
    user: wordsUser(asked, work.reading, work.missing),
  });
  const read = readWords(asked, reply, work.reading, work.unwanted);
  if (read.verdict === "refuse") return { next: "refused", reading: read };
  if (read.verdict === "nothing")
    return halt("noCrossword", "nothingInTheWords");

  // A word that is a slur or worse in every sense is no answer, whatever it was meant for.
  const careful = new Set<string>();
  for (const { letters } of read.words)
    if ((await store.define(letters))?.caution != null) careful.add(letters);
  const reading = {
    ...read,
    words: read.words.filter((w) => !careful.has(w.letters)),
  };

  const wordRounds = work.wordRounds + 1;
  const sets = chooseSets(reading.words, asked);
  if (reading.title !== null && sets.length > 1)
    return { reading, wordRounds, missing: null, next: "grid" };
  if (wordRounds >= ROUNDS)
    return halt(
      "noCrossword",
      reading.title === null ? "noTitle" : "tooFewWords",
    );
  return {
    reading,
    wordRounds,
    missing: whatIsMissing(reading, "There are too few that fit a grid."),
    next: "words",
  };
};

function whatIsMissing(
  reading: NonNullable<Work["reading"]>,
  why: string,
): string {
  const lengths = reading.words.map((w) => w.letters.length);
  return [
    why,
    ...reading.leftOut.map((line) => `Left out: ${line}.`),
    ...reading.words
      .filter((w) => lengths.filter((l) => l === w.letters.length).length === 1)
      .map(
        (w) =>
          `${w.written} has no partner. Offer answers of ${w.letters.length} letters.`,
      ),
  ].join("\n");
}

/** How long the builder has, how much longer when it found next to nothing, and the most black squares. */
const BUILD: Readonly<
  Record<
    SlopSize,
    { ms: number; more: number; mostBlack: number; keep: number }
  >
> = {
  9: { ms: 4000, more: 6000, mostBlack: 18, keep: 9 },
  15: { ms: 10_000, more: 8000, mostBlack: 45, keep: 6 },
};
/** Fewer than this is nothing to pick between, so the builder goes on. */
const FEW = 3;
const SAME_SET = 3;
const sameTheme = (a: FoundGrid, b: FoundGrid): boolean =>
  a.theme.map((w) => w.letters).join() === b.theme.map((w) => w.letters).join();

/** 0 to 1: the list's own score, whether a dictionary knows the word, and less for a name. */
async function qualities(
  grids: readonly { readonly rows: readonly string[] }[],
  store: Tools["words"],
): Promise<Map<string, number>> {
  const all = [...new Set(grids.flatMap(({ rows }) => answersIn(rows)))];
  return new Map(
    await Promise.all(
      all.map(async (word) => {
        const definition = await store.define(word);
        const score = Math.min(1, ((store.scoreOf(word) ?? 50) - 45) / 45);
        const known = definition?.found === true ? 0.4 : 0;
        return [
          word,
          score * 0.6 + known - (isNameOnly(definition) ? 0.2 : 0),
        ] as const;
      }),
    ),
  );
}

const grid: RunStep = async (
  asked,
  work,
  { grids, words: store, seed, tried },
) => {
  const reading = work.reading!;
  const { ms, more, mostBlack, keep } = BUILD[asked.size];
  const lines = [
    reading.title,
    reading.idea,
    reading.turned,
    asked.words,
  ].filter((l) => l !== null);
  const sets = chooseSets(reading.words, asked, work.searches);
  const build = async (
    some: typeof sets,
    time: number,
  ): Promise<FoundGrid[]> => {
    const found = await grids.build(
      {
        size: asked.size,
        sets: some.map((theme) => ({
          entries: theme.map((w) => w.letters),
          leaveOut: [...new Set([...keptOut(lines, theme), ...work.unwanted])],
        })),
        seed: seed + work.searches * 101,
        ms: time,
        mostBlack,
      },
      (rows) => tried?.(maskOf(rows)),
    );
    const quality = await qualities(found, store);
    return found.flatMap(({ rows }) => {
      // An answer that was offered and turned up by itself is of the theme as much as those asked for.
      const answers = new Set(answersIn(rows));
      const theme = reading.words.filter((w) => answers.has(w.letters));
      const letters = new Set(theme.map((w) => w.letters));
      if (putsInWords(rows, lines, letters)) return [];
      if (!linePasses("words", asked.words, [...letters])) return [];
      const value = gridValue(rows, letters, (w) => quality.get(w)!);
      return [{ rows, theme, value }];
    });
  };

  const first = Math.max(2, Math.ceil(sets.length / 2));
  let found = sets.length === 0 ? [] : await build(sets.slice(0, first), ms);
  if (found.length < FEW && sets.length > 0)
    found = [
      ...found,
      ...(await build(sets.length > first ? sets.slice(first) : sets, more)),
    ];
  const searches = work.searches + 1;
  if (found.length === 0) {
    if (work.held)
      return { searches, grids: [], ...work.held, held: null, next: "clues" };
    if (work.wordRounds >= ROUNDS)
      return halt("noCrossword", "noGrid", { searches, grids: [] });
    return {
      searches,
      grids: [],
      missing: whatIsMissing(reading, "No grid could be made from these."),
      next: "words",
    };
  }

  // The best few, and not all from one set, so there is something to pick between.
  const best: FoundGrid[] = [];
  for (const one of found.sort((a, b) => b.value - a.value)) {
    if (best.length >= keep) break;
    if (best.filter((g) => sameTheme(g, one)).length < SAME_SET) best.push(one);
  }
  return { searches, grids: best, next: "pick" };
};

const WORSE = new Set(["crude", "unpleasant"]);
/** Bad answers past which it is worth building again. */
const MOST_BAD: Readonly<Record<SlopSize, number>> = { 9: 2, 15: 4 };
/** With no board fit to use, one more search, if that leaves time to write and check the clues. */
const MOST_PICKS = 3;
const LATEST_MS = 90_000;

const pick: RunStep = async (asked, work, { call, words: store, seed }) => {
  const all = [...new Set(work.grids.flatMap((g) => answersIn(g.rows)))].sort();
  const reply = await call({
    task: "pick",
    model: "main",
    effort: "low",
    system: PICK,
    user: pickUser(asked, all),
  });
  const bad = new Map(
    listOf(reply.bad).flatMap((row) =>
      isObject(row) ? [[lettersIn(row.w), textOf(row.k)] as const] : [],
    ),
  );
  const few = new Set(listOf(reply.names).map(lettersIn));

  const read = await Promise.all(
    work.grids.map(async (g) => {
      const board = await readBoard(g.rows, g.theme, store.define, few);
      const fill = board.entries.filter((e) => !e.theme && bad.has(e.letters));
      const named = new Set(
        board.entries.filter((e) => e.fewKnow).map((e) => e.id),
      );
      const cross = board.entries.some(
        (e) => named.has(e.id) && e.crosses.some((id) => named.has(id)),
      );
      const crude = fill.some((e) => WORSE.has(bad.get(e.letters)!));
      const plan = planBoard(board, asked.size, asked.level, seed);
      return {
        board,
        jobs: plan.jobs,
        cross,
        crude,
        bad: fill.length,
        value:
          g.value - fill.length * 0.06 - named.size * 0.02 + plan.worth * 0.01,
      };
    }),
  );
  const [best] = read
    .filter((r) => !r.cross && !r.crude)
    .sort((a, b) => b.value - a.value);
  const picks = work.picks + 1;
  const passedOver = {
    crossing: read.filter((r) => r.cross).length,
    crude: read.filter((r) => r.crude).length,
  };
  const use =
    best === undefined ? null : { board: best.board, jobs: best.jobs };
  const again =
    best === undefined
      ? !work.held && picks < MOST_PICKS && ran(work) < LATEST_MS
      : picks < ROUNDS && best.bad > MOST_BAD[asked.size];
  // The first search is always followed by another when it found nothing fit to use.
  if (again || (best === undefined && picks < ROUNDS))
    return {
      picks,
      passedOver,
      held: use,
      unwanted: [...new Set([...work.unwanted, ...bad.keys(), ...few])].sort(),
      next: "grid",
    };
  const board = use ?? work.held;
  if (!board)
    return halt("unfinished", "noBoardWorthClues", { picks, passedOver });
  return { picks, passedOver, ...board, held: null, next: "clues" };
};

const clues: RunStep = async (asked, work, { call, writers = 1 }) => {
  const board = work.board!;
  const reading = work.reading!;
  if (work.sentBack.length > 0) {
    const reply = await call({
      task: "fix",
      model: "main",
      effort: "medium",
      system: FIX,
      user: fixUser(asked, reading, board, work.jobs, work.sentBack),
    });
    return {
      choices: [...work.choices, ...readChoices(reply, board, work.choices)],
      sentBack: [],
      next: "checks",
    };
  }
  const replies = await Promise.all(
    splitForWriters(board, writers).map((ids) =>
      call({
        task: "write",
        model: "main",
        effort: "medium",
        system: writeSystem(board.entries.length),
        user: writeUser(asked, reading, board, work.jobs, ids),
      }),
    ),
  );
  const choices = replies.reduce<readonly Choice[]>(
    (had, reply) => [...had, ...readChoices(reply, board, had)],
    [],
  );
  return { choices, next: "checks" };
};

/** Clues in one call. A checker thinks for longer the more it is given, so the calls go side by side. */
const BATCH = { verify: 100, cold: 40, half: 30 };

const LEAST_BATCH = 4;

const checks: RunStep = async (_, work, { call, words: store }) => {
  const board = work.board!;
  const by = new Map(board.entries.map((e) => [e.id, e]));
  const unread = work.choices.filter((c) => c.faults === null);
  const code = await codeFaults(board, unread, store.define);
  const items = unread
    .filter((_, i) => code[i]!.faults.length === 0)
    .map(({ key, id, text }): Measured => ({
      key,
      letters: by.get(id)!.letters,
      text,
    }));

  const solve = async (
    task: "cold" | "half",
    batch: readonly Measured[],
  ): Promise<Record<string, string>> => {
    try {
      return await call(
        {
          task,
          model: "small",
          effort: "low",
          system: task === "cold" ? COLD : HALF,
          user: (task === "cold" ? coldLines : halfLines)(batch),
        },
        (reply) => readAnswers(reply, batch),
      );
    } catch (error) {
      // One clue can put a solver off a whole batch, and seldom for a good reason. It is asked in halves,
      // and a clue that is still not read goes unmeasured, so it is never printed.
      if (!(error instanceof Halt) || error.because !== "modelRefused")
        throw error;
      if (batch.length <= LEAST_BATCH) return {};
      const middle = Math.ceil(batch.length / 2);
      const halves = [batch.slice(0, middle), batch.slice(middle)];
      return Object.assign(
        {},
        ...(await together(halves.map((half) => solve(task, half)))),
      ) as Record<string, string>;
    }
  };
  const solveAll = async (task: "cold" | "half") =>
    Object.assign(
      {},
      ...(await together(
        batches(items, BATCH[task]).map((batch) => solve(task, batch)),
      )),
    ) as Record<string, string>;
  const verify = async (): Promise<Record<string, string>> => {
    const count = Math.ceil(items.length / BATCH.verify);
    const each = Math.ceil(items.length / count);
    const said = await Promise.all(
      Array.from({ length: count }, (_, n) =>
        items.slice(n * each, (n + 1) * each),
      ).map(async (some) =>
        readFaults(
          await call({
            task: "verify",
            model: "main",
            effort: "low",
            system: VERIFY,
            user: some
              .map(
                (x) =>
                  `${x.key} ${by.get(x.key.split(".")[0]!)!.written ?? x.letters}: ${x.text}`,
              )
              .join("\n"),
          }),
          some.map((x) => x.key),
        ),
      ),
    );
    return Object.assign({}, ...said) as Record<string, string>;
  };
  // All three are begun before any is waited for, and all are heard, so each call is counted.
  const [marked, cold, helped] = await together([
    verify(),
    solveAll("cold"),
    solveAll("half"),
  ]);

  const asked = new Map(items.map((x) => [x.key, x]));
  const read = new Map(
    unread.map((c, i): [string, Choice] => {
      const item = asked.get(c.key);
      const mark = marked![c.key];
      return [
        c.key,
        {
          ...c,
          doubts: code[i]!.doubts,
          faults: [...code[i]!.faults, ...(mark === undefined ? [] : [mark])],
          got: item === undefined ? null : gotOf(item, cold!, helped!),
        },
      ];
    }),
  );
  return {
    choices: work.choices.map((c) => read.get(c.key) ?? c),
    next: "choose",
  };
};

/** Waits for all, then throws what the first to fail threw. */
export async function together<T>(all: readonly Promise<T>[]): Promise<T[]> {
  const ended = await Promise.allSettled(all);
  return ended.map((one) => {
    if (one.status === "rejected") throw one.reason;
    return one.value;
  });
}

const REWRITES = 2;

const choose: RunStep = (asked, work, { seed }) => {
  const board = work.board!;
  const facts = {
    board,
    size: asked.size,
    level: asked.level,
    jobs: work.jobs,
    choices: work.choices,
  };
  const chosen = chooseClues({ ...facts, seed });
  const { picked, measure, faults, without } = chosen;
  const kept = { picked, measure, levelFaults: faults };
  if (without.length === 0 && faults[asked.level].length === 0)
    return Promise.resolve({ ...kept, next: "compile" });
  if (work.rewrites >= REWRITES)
    return Promise.resolve(
      halt(
        "unfinished",
        without.length > 0 ? "entryWithNoClue" : "notOfTheLevel",
        kept,
      ),
    );

  const turned = turnJobs({ ...facts, picked });
  const jobs: Record<string, Job> = {
    ...work.jobs,
    ...Object.fromEntries(turned),
  };
  const back = new Set([...without, ...turned.keys()]);
  const sentBack = board.entries
    .filter((e) => back.has(e.id))
    .map(({ id }): SentBack => ({
      id,
      why: work.choices
        .filter((c) => c.id === id)
        .map((c) => {
          const did = {
            once: "came at once",
            letters: "came with half its letters",
            hard: "never came",
          };
          const why =
            c.faults?.join("; ") ||
            (c.got === null ? "" : `${did[c.got]}, so it does not do this job`);
          return `"${c.text}" ${why}`;
        }),
    }));
  return Promise.resolve({
    ...kept,
    jobs,
    sentBack,
    rewrites: work.rewrites + 1,
    next: "clues",
  });
};

const compileStep: RunStep = (_, work, { now, seed }) => {
  const texts = Object.fromEntries(
    Object.entries(work.picked).map(([id, key]) => [
      id,
      work.choices.find((c) => c.key === key)!.text,
    ]),
  );
  const { document } = finished(work.board!, texts, {
    title: work.reading!.title!,
    at: now(),
    seed,
  });
  return Promise.resolve(
    document === null
      ? halt("unfinished", "doesNotCompile")
      : { document, next: "done" },
  );
};

export const RUN: Readonly<Record<Step, RunStep>> = {
  words,
  grid,
  pick,
  clues,
  checks,
  choose,
  compile: compileStep,
};
