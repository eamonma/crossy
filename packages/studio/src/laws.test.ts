// The laws of design/studio/ARCHITECTURE.md, section 8, attacked with random puzzles and random
// commands. The vectors say what each command does; these say what no run of them can break.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { numberGrid } from "@crossy/engine";
import type {
  ClueSource,
  Place,
  StudioDocument,
} from "@crossy/protocol/studio";
import {
  apply,
  canonical,
  ChangeDoesNotFit,
  check,
  compile,
  createDocument,
  derive,
  diff,
  lettersOf,
  merge,
  migrate,
  NO_HISTORY,
  NotPublishable,
  patch,
  placeThemeEntries,
  readHistory,
  record,
  shownClue,
  standingGrid,
  stepBack,
  stepForward,
  validate,
  warnings,
} from "./index";
import type { Command, GridCommand } from "./index";
import { plainView } from "./testing";

const SIDE = 5;
const RUNS = { numRuns: 300 };

// Small alphabets, so clues, letters and entries meet often. Squares reach past the grid.
const square = fc.integer({ min: -1, max: SIDE * SIDE });
const squares = fc.uniqueArray(square, { minLength: 1, maxLength: 6 });
const values = fc.array(fc.constantFrom("A", "b", "C", "AB", "", "é"), {
  minLength: 6,
  maxLength: 6,
});
const word = fc.stringOf(fc.constantFrom("A", "B", "C"), {
  minLength: 1,
  maxLength: 5,
});
const written = fc.oneof(
  word,
  fc.constantFrom("a b", "A-B c", "ab's c", "the irs", "theirs"),
);
const clueId = fc.constantFrom("c1", "c2", "c3", "c4", "bad id");
const source: fc.Arbitrary<ClueSource> = fc.constantFrom(
  "maker",
  "clueBook",
  "dictionary",
  "suggested",
  "import",
);
const place: fc.Arbitrary<Place> = fc.record({
  dir: fc.constantFrom("across" as const, "down" as const),
  row: fc.integer({ min: 0, max: 6 }),
  col: fc.integer({ min: 0, max: 6 }),
});
const text = fc.fullUnicodeString({ maxLength: 8 });
const parts = fc.array(
  fc.oneof(
    { weight: 3, arbitrary: fc.record({ t: text }) },
    {
      weight: 2,
      arbitrary: fc.record({
        t: text,
        s: fc.array(
          fc.constantFrom("i" as const, "b" as const, "sup" as const),
        ),
      }),
    },
    { weight: 1, arbitrary: fc.record({ ref: place, was: fc.constant("AB") }) },
  ),
  { maxLength: 4 },
);
const on = fc.boolean();
const is = fc.constant;
const run = is({
  at: "2026-12-21T00:00:00Z",
  engine: "test 1",
  seed: 1,
  wordLists: [],
  minScore: 50,
  ownWords: 0,
});

const pick = <T>(...choices: [number, fc.Arbitrary<T>][]): fc.Arbitrary<T> =>
  fc.oneof(...choices.map(([weight, arbitrary]) => ({ weight, arbitrary })));

type Suggest = Extract<GridCommand, { type: "suggest" }>;
const suggest: fc.Arbitrary<Suggest> = fc.record(
  {
    type: is("suggest" as const),
    squares,
    values,
    run,
    blocks: fc.uniqueArray(square, { maxLength: 4 }),
    replacing: fc.oneof(squares, is(Array.from({ length: 49 }, (_, i) => i))),
  },
  { requiredKeys: ["type", "squares", "values"] },
);
const gridCommand: fc.Arbitrary<GridCommand> = pick<GridCommand>(
  [6, fc.record({ type: is("fill" as const), squares, values })],
  [4, suggest],
  [2, fc.record({ type: is("clear" as const), squares })],
  [
    2,
    fc.record({
      type: fc.constantFrom(
        "accept" as const,
        "lock" as const,
        "unlock" as const,
      ),
      squares,
    }),
  ],
  [
    3,
    fc.record({
      type: fc.constantFrom("addBlock" as const, "removeBlock" as const),
      squares: fc.uniqueArray(square, { minLength: 1, maxLength: 2 }),
      alone: on,
    }),
  ],
  [
    2,
    fc.record({
      type: fc.constantFrom(
        "setVoid" as const,
        "setCircle" as const,
        "setGiven" as const,
      ),
      squares: fc.uniqueArray(square, { minLength: 1, maxLength: 2 }),
      on,
    }),
  ],
  [
    1,
    fc.record({
      type: is("setShade" as const),
      squares,
      shade: fc.constantFrom("gray", "", null),
    }),
  ],
  [
    2,
    fc.record({
      type: is("setBar" as const),
      square,
      side: fc.constantFrom("barRight" as const, "barBelow" as const),
      on,
    }),
  ],
  [
    1,
    fc.record({
      type: is("resize" as const),
      rows: fc.integer({ min: 0, max: 7 }),
      cols: fc.integer({ min: 0, max: 7 }),
    }),
  ],
);

const otherCommand: fc.Arbitrary<Command> = pick<Command>(
  [
    6,
    fc.record({
      type: is("addClue" as const),
      letters: word,
      clue: fc.record({ id: clueId, parts, source }),
      at: place,
    }),
  ],
  [
    3,
    fc.record(
      {
        type: is("editClue" as const),
        letters: word,
        clueId,
        parts,
        difficulty: fc.constantFrom(1 as const, 3 as const, null),
        ignoredWarnings: fc.array(is("LONG"), { maxLength: 1 }),
        at: place,
      },
      { requiredKeys: ["type", "letters", "clueId"] },
    ),
  ],
  [2, fc.record({ type: is("acceptClue" as const), letters: word, clueId })],
  [
    3,
    fc.record({
      type: is("setFinalClue" as const),
      letters: word,
      clueId: fc.option(clueId, { nil: null }),
    }),
  ],
  [2, fc.record({ type: is("removeClue" as const), letters: word, clueId })],
  [
    2,
    fc.record({
      type: is("moveClue" as const),
      letters: word,
      clueId,
      to: fc.integer({ min: -1, max: 4 }),
    }),
  ],
  [
    2,
    written.chain((answer) =>
      fc.record({
        type: is("setAnswer" as const),
        letters: fc.oneof(is(lettersOf(answer)), word),
        fields: fc.record(
          {
            answer: fc.option(is(answer)),
            note: fc.option(text),
            revealer: fc.constantFrom(true as const, null),
            required: fc.option(on),
          },
          { requiredKeys: [] },
        ),
        at: place,
      }),
    ),
  ],
  [
    1,
    fc.record({
      type: fc.constantFrom(
        "removeAnswer" as const,
        "removeThemeEntry" as const,
      ),
      letters: word,
    }),
  ],
  [2, fc.record({ type: is("addThemeEntry" as const), answer: written })],
  [
    2,
    fc.record({
      type: fc.constantFrom("exclude" as const, "allow" as const),
      word: written,
    }),
  ],
  [
    1,
    fc.record({
      type: is("setRule" as const),
      rules: fc.record(
        {
          symmetry: fc.constantFrom(
            "none" as const,
            "rotational" as const,
            "quarterTurn" as const,
            "leftRight" as const,
            "upDown" as const,
            "diagonal" as const,
            "antiDiagonal" as const,
          ),
          minEntryLength: fc.integer({ min: -1, max: 4 }),
          enumerations: on,
        },
        { requiredKeys: [] },
      ),
    }),
  ],
  [
    1,
    fc.record({
      type: is("setMeta" as const),
      meta: fc.record({ title: text, editor: text }, { requiredKeys: [] }),
    }),
  ],
  [1, fc.record({ type: is("setNotes" as const), notes: text })],
  [
    1,
    fc.record({
      type: is("setAutofill" as const),
      settings: fc.record({ minScore: fc.integer({ min: 0, max: 100 }) }),
    }),
  ],
);
const command = pick<Command>([6, gridCommand], [5, otherCommand]);
const commands = fc.array(command, { maxLength: 40 });

const runAll = (document: StudioDocument, list: readonly Command[]) =>
  list.reduce(apply, document);
const start = createDocument({
  rows: SIDE,
  cols: SIDE,
  preset: "american",
  themeEntries: ["a b"],
});
const document = commands.map((list) => runAll(start, list));

const reload = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("the laws of a puzzle document", () => {
  it("INV-S4: every command leaves a sound document and does not touch the one it was given", () => {
    fc.assert(
      fc.property(document, command, (before, c) => {
        const frozen = canonical(before);
        const after = apply(before, c);
        expect(validate(after)).toEqual([]);
        expect(canonical(before)).toBe(frozen);
        // Deterministic, and the same object when nothing changed.
        expect(canonical(apply(reload(before), c))).toBe(canonical(after));
        expect(after === before).toBe(canonical(after) === frozen);
      }),
      { numRuns: 2000 },
    );
  });

  it("INV-S2: no grid command touches an answer or a clue", () => {
    fc.assert(
      fc.property(document, gridCommand, (before, c) => {
        expect(apply(before, c).answers).toBe(before.answers);
      }),
      RUNS,
    );
  });

  it("INV-S1: an entry shows a clue only from the record with its exact letters", () => {
    fc.assert(
      fc.property(document, (d) => {
        for (const entry of derive(d).entries) {
          const own =
            entry.letters === null ? undefined : d.answers[entry.letters];
          expect(entry.clue?.id).toBe(own && shownClue(own)?.id);
          if (own !== undefined) expect(entry.offers).toEqual([]);
        }
      }),
      RUNS,
    );
  });

  it("INV-S1: change a letter and the clue steps aside and is offered; change it back and it returns", () => {
    fc.assert(
      fc.property(document, fc.nat(), (d, n) => {
        const { entries } = derive(d);
        fc.pre(entries.length > 0);
        const entry = entries[n % entries.length]!;
        const covered = entry.squares;
        const letters = "Q".repeat(covered.length);
        const at = { dir: entry.dir, row: entry.row, col: entry.col };
        const [first] = covered;
        const sameEntry = (doc: StudioDocument) =>
          derive(doc).entries.find(
            (e) => e.dir === at.dir && e.row === at.row && e.col === at.col,
          )!;
        const clued = runAll(d, [
          { type: "unlock", squares: covered },
          { type: "fill", squares: covered, values: [...letters] },
          {
            type: "addClue",
            letters,
            clue: { id: "probe", parts: [{ t: "probe" }], source: "maker" },
            at,
          },
          { type: "setFinalClue", letters, clueId: "probe" },
        ]);
        const changed = apply(clued, {
          type: "fill",
          squares: [first!],
          values: ["Z"],
        });
        expect(changed.answers).toBe(clued.answers);
        expect(sameEntry(changed).clue).toBeNull();
        expect(sameEntry(changed).offers).toContain(letters);
        const back = apply(changed, {
          type: "fill",
          squares: [first!],
          values: ["Q"],
        });
        expect(sameEntry(back).clue).toMatchObject({
          id: "probe",
          state: "final",
        });
      }),
      RUNS,
    );
  });

  it("INV-S3: a view kept up to date equals one worked out from nothing", () => {
    fc.assert(
      fc.property(document, commands, (d, list) => {
        let current = d;
        let view = derive(d);
        for (const c of list) {
          current = apply(current, c);
          view = derive(current, view);
        }
        expect(plainView(view)).toEqual(plainView(derive(current)));
      }),
      RUNS,
    );
  });

  it("INV-S5: the changes between any two documents carry one to the other and back", () => {
    fc.assert(
      fc.property(document, document, (a, b) => {
        const changes = reload(diff(a, b));
        expect(canonical(patch(a, changes))).toBe(canonical(b));
        expect(canonical(patch(b, changes, true))).toBe(canonical(a));
        expect(patch(a, [])).toBe(a);
        if (changes.length > 0)
          expect(() => patch(b, changes)).toThrow(ChangeDoesNotFit);
      }),
      RUNS,
    );
  });

  it("INV-S5: undo and redo return the same bytes, including after a reload", () => {
    fc.assert(
      fc.property(document, commands, fc.nat(), (d0, list, n) => {
        let history = NO_HISTORY;
        let current = d0;
        const states = [d0];
        list.forEach((c, at) => {
          const next = apply(current, c);
          history = record(history, { changes: diff(current, next), at });
          if (next !== current) states.push(next);
          current = next;
        });
        expect(history.undo).toHaveLength(states.length - 1);
        history = readHistory(reload(history));
        current = migrate(reload(current));

        const steps = n % states.length;
        for (let i = 0; i < steps; i++) {
          const move = stepBack(history)!;
          current = patch(current, move.step.changes, true);
          history = move.history;
          expect(validate(current)).toEqual([]);
        }
        expect(canonical(current)).toBe(
          canonical(states[states.length - 1 - steps]),
        );
        for (let i = 0; i < steps; i++) {
          const move = stepForward(history)!;
          current = patch(current, move.step.changes);
          history = move.history;
        }
        expect(canonical(current)).toBe(canonical(states.at(-1)));
        expect(stepForward(history)).toBeNull();
      }),
      RUNS,
    );
  });

  it("INV-S9, INV-S15: a field this version does not know survives opening, edits and undo", () => {
    const strange = {
      ...start,
      future: { a: [1] },
      meta: { ...start.meta, mood: "blue" },
      grid: { ...start.grid, wrap: true },
      answers: {
        ...start.answers,
        ZZ: {
          clues: [
            { id: "z", parts: [], source: "maker", accepted: true, tone: 2 },
          ],
          era: 9,
        },
      },
    };
    const kept = (d: unknown): void =>
      expect(d).toMatchObject({
        future: { a: [1] },
        meta: { mood: "blue" },
        grid: { wrap: true },
        answers: { ZZ: { era: 9, clues: [{ tone: 2 }] } },
      });
    fc.assert(
      fc.property(commands, (list) => {
        const opened = migrate(reload(strange));
        const after = runAll(opened, list);
        kept(after);
        const undone = patch(after, diff(opened, after), true);
        kept(undone);
        expect(canonical(undone)).toBe(canonical(strange));
      }),
      RUNS,
    );
  });

  it("INV-S15: a change to a field of the grid this version does not know is a change", () => {
    const wrapped = (wrap: unknown) =>
      ({ ...start, grid: { ...start.grid, wrap } }) as unknown as typeof start;
    const [before, after] = [wrapped({ a: 1 }), wrapped({ a: 2 })];
    for (const [a, b] of [
      [before, after],
      [start, after],
      [after, start],
    ] as const)
      expect(canonical(patch(a, diff(a, b)))).toBe(canonical(b));
  });

  it("INV-S14: a written answer always spells the letters it is kept under", () => {
    fc.assert(
      fc.property(document, (d) => {
        for (const [letters, { answer }] of Object.entries(d.answers))
          if (answer !== undefined) expect(lettersOf(answer)).toBe(letters);
      }),
      RUNS,
    );
  });

  it("INV-S12: check names every suggested letter and every clue that is not accepted", () => {
    fc.assert(
      fc.property(document, (d) => {
        const view = derive(d);
        const problems = check(d, view);
        const of = (code: string) => problems.find((p) => p.code === code);
        expect(of("SUGGESTION_NOT_ACCEPTED")?.squares ?? []).toEqual([
          ...view.slices.suggested,
        ]);
        expect(of("CLUE_NOT_ACCEPTED")?.entries?.length ?? 0).toBe(
          view.entries.filter((e) => e.clue?.accepted === false).length,
        );
        expect(() => warnings(d, view)).not.toThrow();
      }),
      RUNS,
    );
  });

  /** A square and its partners, without those outside the grid. */
  const together = (d: StudioDocument, i: number): number[] =>
    [i, ...derive(d).slices.partnersOf(i)]
      .filter((n) => d.grid.squares[n]!.kind !== "void")
      .sort((a, b) => a - b);

  it("INV-S16: nothing the Studio puts in or takes out changes a square that is the maker's", () => {
    fc.assert(
      fc.property(document, suggest, (before, c) => {
        const after = apply(before, c);
        const gray = derive(before).slices.suggestedBlocks;
        before.grid.squares.forEach((was, i) => {
          const isMakers =
            was.kind === "block"
              ? !gray.has(i)
              : was.kind === "void" ||
                (was.fill !== undefined && !was.suggested);
          if (isMakers) expect(after.grid.squares[i]).toBe(was);
        });
      }),
      { numRuns: 3000 },
    );
  });

  it("INV-S16: and what it puts in is a suggestion, black squares with their partners or not at all", () => {
    let put = 0;
    fc.assert(
      fc.property(document, suggest, (before, c) => {
        const after = apply(before, c);
        const black = (d: StudioDocument, group: number[]) =>
          group.filter((n) => d.grid.squares[n]!.kind === "block");
        after.grid.squares.forEach((is, i) => {
          if (is === before.grid.squares[i]) return;
          if (is.kind === "block") {
            put++;
            expect(is.suggested).toBe(true);
          } else if (is.kind === "open" && is.fill !== undefined)
            expect(is.suggested).toBe(true);
          const group = together(before, i);
          const now = black(after, group);
          if (now.join() !== black(before, group).join())
            expect([0, group.length]).toContain(now.length);
        });
      }),
      { numRuns: 3000 },
    );
    expect(put).toBeGreaterThan(100);
  });

  it("INV-S16: a grid whose letters are all the maker's has no gray black square that closes an entry", () => {
    let closed = 0;
    fc.assert(
      fc.property(document, suggest, (d, c) => {
        const all = d.grid.squares.map((_, i) => i);
        const by = runAll(d, [
          c,
          { type: "unlock", squares: all },
          { type: "fill", squares: all, values: all.map(() => "A") },
        ]);
        const { entries, slices } = derive(by);
        const { cols } = by.grid;
        for (const { dir, row, col, squares: own } of entries) {
          const [step, from, length] =
            dir === "across" ? [1, col, cols] : [cols, row, by.grid.rows];
          const ends = [
            ...(from > 0 ? [own[0]! - step] : []),
            ...(from + own.length < length ? [own.at(-1)! + step] : []),
          ];
          for (const end of ends) {
            const square = by.grid.squares[end]!;
            if (square.kind === "block" && square.suggested) closed++;
            expect(slices.suggestedBlocks.has(end)).toBe(false);
          }
        }
      }),
      RUNS,
    );
    expect(closed).toBeGreaterThan(100);
  });

  it("INV-S16: what stands for the filler is the maker's, and it stands whatever a build puts in", () => {
    fc.assert(
      fc.property(document, suggest, (d, c) => {
        const all = d.grid.squares.map((_, i) => i);
        const stands = [...standingGrid(d, { blocks: true }).pattern.join("")];
        const after = apply(d, {
          ...c,
          blocks: c.blocks ?? [],
          replacing: all,
        });
        const now = [...standingGrid(after, { among: [] }).pattern.join("")];
        stands.forEach((s, i) => {
          if (s !== ".") expect(now[i]).toBe(s);
        });
      }),
      RUNS,
    );
  });

  it("INV-S4: a theme entry put in the grid is there, or nothing is changed", () => {
    let placed = 0;
    fc.assert(
      fc.property(document, word, place, fc.nat(), (d, letters, to, n) => {
        fc.pre(letters.length > 1);
        const { entries } = derive(d);
        const filled = entries.filter((e) => e.letters !== null);
        const moved =
          n % 2 === 0 ? filled[n % (filled.length || 1)] : undefined;
        const one =
          moved === undefined
            ? { letters, to }
            : {
                letters: moved.letters!,
                to,
                from: { dir: moved.dir, row: moved.row, col: moved.col },
              };
        const result = placeThemeEntries(d, [one]);
        if (result.status === "cannot") return;
        placed++;
        const after = runAll(d, result.commands);
        expect(validate(after)).toEqual([]);
        expect(after.answers).toBe(d.answers);
        const there = derive(after).entries.find(
          (e) => e.dir === to.dir && e.row === to.row && e.col === to.col,
        );
        expect(there?.letters).toBe(one.letters);
        for (const i of there!.squares)
          expect(after.grid.squares[i]).not.toHaveProperty("suggested");
      }),
      { numRuns: 2000 },
    );
    expect(placed).toBeGreaterThan(50);
  });

  // Two devices with a base in common. Black squares keep entries short, so that some edits miss
  // each other; a few commands each, so that some do not.
  const edits = fc.array(
    pick<Command>(
      [3, command],
      [
        2,
        square.map((i) => ({
          type: "removeBlock",
          squares: [i],
          alone: true,
        })),
      ],
      [
        1,
        fc.record({
          type: is("addClue" as const),
          letters: is("AB"),
          clue: fc.record({ id: clueId, parts, source }),
        }),
      ],
    ),
    { maxLength: 4 },
  );
  const sides = fc
    .tuple(
      fc.uniqueArray(square, { maxLength: 12 }),
      fc.array(command, { maxLength: 12 }),
      edits,
      edits,
    )
    .map(([blocks, before, one, two]) => {
      const pattern: Command = {
        type: "addBlock",
        squares: blocks,
        alone: true,
      };
      const base = runAll(start, [...before, pattern]);
      return {
        base,
        mine: runAll(base, one),
        theirs: runAll(base, two),
        one,
        two,
      };
    });

  /** What a square holds, by the parts that change on their own; none for a square not there. */
  const squareParts = (d: StudioDocument, row: number, col: number) => {
    const { rows, cols, squares: all } = d.grid;
    if (row >= rows || col >= cols) return {};
    const {
      fill,
      suggested,
      run: from,
      locked,
      given,
      ...marks
    } = {
      ...(all[row * cols + col] as Extract<
        (typeof all)[number],
        { kind: "open" }
      >),
    };
    return {
      ...marks,
      // An empty square and one that is not there have the same letter: none.
      letter: fill && canonical({ fill, suggested, from, locked, given }),
    } as Record<string, unknown>;
  };

  it("INV-S7: a merge never leaves one entry, on any of the four grids, with changes from both sides", () => {
    let merges = 0;
    fc.assert(
      fc.property(sides, ({ base, mine, theirs }) => {
        const result = merge(base, mine, theirs);
        if (result.status === "clash") return;
        /** Changed by one side, and not just as the other side did. */
        const changedBy = (side: StudioDocument, other: StudioDocument) => {
          const changed = new Set<string>();
          for (let row = 0; row < 8; row++)
            for (let col = 0; col < 8; col++) {
              const [was, is, others] = [base, side, other].map((d) =>
                squareParts(d, row, col),
              );
              for (const part of Object.keys({ ...was, ...is }))
                if (is![part] !== was![part] && is![part] !== others![part])
                  changed.add(`${row}/${col}`);
            }
          return changed;
        };
        const [byMine, byTheirs] = [
          changedBy(mine, theirs),
          changedBy(theirs, mine),
        ];
        if (byMine.size > 0 && byTheirs.size > 0) merges++;
        for (const d of [base, mine, theirs, result.document])
          for (const entry of derive(d).entries) {
            const holds = (changed: ReadonlySet<string>) =>
              entry.squares.some((i) =>
                changed.has(
                  `${Math.floor(i / d.grid.cols)}/${i % d.grid.cols}`,
                ),
              );
            expect(holds(byMine) && holds(byTheirs)).toBe(false);
          }
      }),
      { numRuns: 3000 },
    );
    // The law says nothing if every pair clashed.
    expect(merges).toBeGreaterThan(50);
  });

  it("INV-S7: swapping the sides gives the same document, and it passes every check", () => {
    fc.assert(
      fc.property(sides, ({ base, mine, theirs }) => {
        const result = merge(base, mine, theirs);
        expect(canonical(merge(base, theirs, mine))).toBe(canonical(result));
        if (result.status === "merged")
          expect(validate(result.document)).toEqual([]);
      }),
      { numRuns: 2000 },
    );
  });

  it("INV-S7: everything either side changed is in the merge, and nothing else is", () => {
    const LISTS = /^autofill\/(excluded|runs)$|^ans\/[^/]+\/order$/;
    const clueIds = (d: StudioDocument, letters: string) =>
      (d.answers[letters]?.clues ?? []).map(({ id }) => id);
    /** A member is in the merge when a side added it, or both kept it. */
    const together = (was: string[], one: string[], two: string[]) =>
      [...new Set([...was, ...one, ...two])]
        .filter((x) =>
          was.includes(x)
            ? one.includes(x) && two.includes(x)
            : one.includes(x) || two.includes(x),
        )
        .sort();
    fc.assert(
      fc.property(sides, ({ base, mine, theirs }) => {
        const result = merge(base, mine, theirs);
        if (result.status === "clash") return;
        const merged = result.document;
        const plain = (a: StudioDocument, b: StudioDocument) =>
          diff(a, b).filter(({ path }) => !LISTS.test(path));
        const expected = new Map(
          [...plain(base, mine), ...plain(base, theirs)].map((change) => [
            change.path,
            change,
          ]),
        );
        expect(plain(base, merged)).toEqual(
          [...expected.values()].sort((a, b) => (a.path < b.path ? -1 : 1)),
        );
        const words = (d: StudioDocument) => d.autofill.excluded;
        expect(words(merged)).toEqual(
          together(words(base), words(mine), words(theirs)),
        );
        for (const letters of Object.keys(merged.answers)) {
          const [was, one, two, is] = [base, mine, theirs, merged].map((d) =>
            clueIds(d, letters),
          );
          expect([...is!].sort()).toEqual(together(was!, one!, two!));
          // A side that chose another clue to show sees the one it chose.
          const [had, first, second, shows] = [base, mine, theirs, merged].map(
            (d) => d.answers[letters] && shownClue(d.answers[letters])?.id,
          );
          for (const chosen of [first, second])
            if (chosen !== had) expect(shows).toBe(chosen);
          if (first === had && second === had) expect(shows).toBe(had);
        }
      }),
      { numRuns: 3000 },
    );
  });

  /**
   * What a side's commands did, as commands that do the same on the other side's grid. A merge sees
   * documents, so a command that did nothing on its own device is not an edit (taking out a black
   * square that was not there), and a black square's partners are the ones it had there.
   */
  const stepsTaken = (base: StudioDocument, list: readonly Command[]) => {
    const steps: Command[] = [];
    let current = base;
    const one = (c: Command): void => {
      const { squares: was } = current.grid;
      const next = apply(current, c);
      if (next === current) return;
      current = next;
      if (c.type !== "addBlock" && c.type !== "removeBlock") {
        steps.push(c);
        return;
      }
      const changed = next.grid.squares.flatMap((s, i) =>
        s.kind === was[i]!.kind ? [] : [i],
      );
      steps.push({ type: c.type, squares: changed, alone: true });
    };
    for (const c of list)
      if (!("squares" in c) || c.type === "suggest") one(c);
      else
        c.squares.forEach((i, n) =>
          one({
            ...c,
            squares: [i],
            ...("values" in c && { values: [c.values[n] ?? ""] }),
          }),
        );
    return steps;
  };

  it("INV-S7: a merge equals doing both sides' edits one after the other, when their order does not matter", () => {
    let compared = 0;
    fc.assert(
      fc.property(sides, ({ base, mine, theirs, one, two }) => {
        // The same autofill on both sides is one run in a merge, and two when it is done twice.
        const autofills = (list: readonly Command[]) =>
          list.some((c) => c.type === "suggest" && c.run !== undefined);
        if (autofills(one) && autofills(two)) return;
        // Which suggested black squares are free to go is read from the grid it runs on.
        if ([...one, ...two].some((c) => c.type === "suggest" && c.blocks))
          return;
        const result = merge(base, mine, theirs);
        if (result.status === "clash") return;
        const [then, before] = [
          runAll(mine, stepsTaken(base, two)),
          runAll(theirs, stepsTaken(base, one)),
        ];
        if (canonical(then) !== canonical(before)) return;
        compared++;
        expect(canonical(result.document)).toBe(canonical(then));
      }),
      { numRuns: 3000 },
    );
    expect(compared).toBeGreaterThan(50);
  });

  it("INV-S7, INV-S15: a field this version does not know survives a merge, from the base or one side", () => {
    const strange = (d: StudioDocument, tone: number) =>
      ({
        ...d,
        future: { tone },
        meta: { ...d.meta, mood: tone },
        grid: { ...d.grid, wrap: { tone } },
        autofill: { ...d.autofill, speed: tone },
        answers: {
          ...d.answers,
          ZZ: {
            clues: [
              { id: "z", parts: [], source: "maker", accepted: true, tone },
            ],
            era: tone,
          },
        },
      }) as unknown as StudioDocument;
    const kept = { future: { tone: 1 }, meta: { mood: 1 } };
    const everywhere = {
      ...kept,
      grid: { wrap: { tone: 1 } },
      autofill: { speed: 1 },
      answers: { ZZ: { era: 1, clues: [{ tone: 1 }] } },
    };
    const titled = (d: StudioDocument) =>
      apply(d, { type: "setMeta", meta: { title: "T" } });
    fc.assert(
      fc.property(sides, ({ base, mine, theirs }) => {
        const old = strange(base, 0);
        for (const [a, b, c] of [
          [strange(base, 1), strange(mine, 1), strange(theirs, 1)],
          [old, strange(titled(mine), 0), strange(theirs, 1)],
          [base, titled(mine), strange(theirs, 1)],
        ] as const) {
          const result = merge(a, b, c);
          if (result.status === "merged")
            expect(result.document).toMatchObject(everywhere);
        }
        expect(merge(old, titled(old), strange(base, 1))).toMatchObject({
          status: "merged",
          document: { ...everywhere, meta: { mood: 1, title: "T" } },
        });
      }),
      RUNS,
    );
  });

  // A puzzle ready to publish, still with whatever else the maker left in it.
  const finished = document.map((d) => {
    const all = d.grid.squares.map((_, i) => i);
    const empty = all.filter((i) => {
      const s = d.grid.squares[i]!;
      return s.kind === "open" && s.fill === undefined;
    });
    const filled = runAll(d, [
      ...all.flatMap((i) =>
        (["barRight", "barBelow"] as const).map((side): Command => ({
          type: "setBar",
          square: i,
          side,
          on: false,
        })),
      ),
      { type: "setGiven", squares: all, on: false },
      { type: "accept", squares: all },
      {
        type: "fill",
        squares: empty,
        values: empty.map((i) => "ABC"[i % 3]!),
      },
      { type: "setMeta", meta: { title: " A title" } },
    ]);
    const { entries } = derive(filled);
    return runAll(
      filled,
      check(filled).flatMap(({ code, entries: places = [] }) =>
        places.flatMap(({ dir, row, col }, n): Command[] => {
          const letters = entries.find(
            (e) => e.dir === dir && e.row === row && e.col === col,
          )!.letters!;
          if (code === "ANSWER_FORM_GUESSED")
            return [
              { type: "setAnswer", letters, fields: { answer: letters } },
            ];
          const id = `${code}-${n}`;
          return [
            {
              type: "addClue",
              letters,
              clue: { id, parts: [{ t: ` for  ${id} ` }], source: "maker" },
            },
            { type: "setFinalClue", letters, clueId: id },
          ];
        }),
      ),
    );
  });

  it("INV-S12: only accepted letters and accepted clues are published, on the grid a room numbers", () => {
    fc.assert(
      fc.property(finished, (d) => {
        expect(check(d)).toEqual([]);
        const { puzzle, features, title } = compile(d);
        expect(title).toBe("A title");
        const { rows, cols, squares: all } = d.grid;
        expect(puzzle.solution).toEqual(
          all.map((s) => (s.kind === "open" ? s.fill : null)),
        );
        expect(puzzle.blocks).toEqual(
          all.flatMap((s, i) => (s.kind === "open" ? [] : [i])),
        );
        expect(features.rebus).toBe(
          puzzle.solution.some((value) => (value?.length ?? 0) > 1),
        );
        // A room has no bars and no voids, and numbers the same entries.
        const room = numberGrid({ rows, cols, blocks: new Set(puzzle.blocks) });
        for (const dir of ["across", "down"] as const) {
          expect(
            puzzle.clues[dir].map((c) => [c.number, c.cellIndices]),
          ).toEqual(room[dir].map((e) => [e.number, e.squares]));
          for (const { text: clue, runs, cellIndices } of puzzle.clues[dir]) {
            const word = cellIndices.map((i) => puzzle.solution[i]).join("");
            expect(shownClue(d.answers[word]!)?.accepted).toBe(true);
            // The run laws of PROTOCOL.md section 12.
            expect(clue).toMatch(/^\S+( \S+)*$/);
            if (runs === undefined) continue;
            expect(runs.map(({ t }) => t).join("")).toBe(clue);
            expect(runs.some(({ s }) => s !== undefined)).toBe(true);
            runs.forEach(({ t, s }, i) => {
              expect(t).not.toBe("");
              expect(s).not.toEqual([]);
              if (i > 0) expect(s).not.toEqual(runs[i - 1]!.s);
            });
          }
        }
      }),
      RUNS,
    );
  });

  it("INV-S12: one suggested letter, or one clue not accepted, stops it", () => {
    fc.assert(
      fc.property(finished, fc.nat(), (d, n) => {
        const { entries, slices } = derive(d);
        fc.pre(entries.length > 0);
        const { letters, squares: covered } = entries[n % entries.length]!;
        const i = covered[n % covered.length]!;
        const suggested = runAll(d, [
          { type: "unlock", squares: [i] },
          { type: "clear", squares: [i] },
          {
            type: "suggest",
            squares: [i],
            values: [slices.letters.get(i)!],
            run: {
              at: "",
              engine: "",
              seed: 1,
              wordLists: [],
              minScore: 0,
              ownWords: 0,
            },
          },
        ]);
        const unaccepted = runAll(d, [
          ...d.answers[letters!]!.clues.map(({ id }): Command => ({
            type: "removeClue",
            letters: letters!,
            clueId: id,
          })),
          {
            type: "addClue",
            letters: letters!,
            clue: { id: "s", parts: [{ t: "S" }], source: "suggested" },
          },
        ]);
        for (const stopped of [suggested, unaccepted])
          expect(() => compile(stopped)).toThrow(NotPublishable);
      }),
      RUNS,
    );
  });

  it("INV-S12: what is private changes nothing that is published, and is nowhere in it", () => {
    const MARK = "PLANTED";
    /** A field no version knows, in every object. */
    const strange = <T>(value: T): T => {
      if (Array.isArray(value)) return value.map(strange) as T;
      if (value === null || typeof value !== "object") return value;
      const fields = Object.entries(value).map(([k, v]) => [k, strange(v)]);
      return { ...Object.fromEntries(fields), [MARK]: MARK } as T;
    };
    const planted = (d: StudioDocument): StudioDocument => {
      const used = new Set(derive(d).entries.map((e) => e.letters));
      const refs = [{ id: MARK, version: MARK }];
      const answers = Object.entries(d.answers).map(([letters, own]) => {
        const shown = used.has(letters) ? shownClue(own)?.id : undefined;
        return [
          letters,
          {
            ...own,
            note: MARK,
            explanation: MARK,
            // With counts on, the maker's own count is printed.
            ...(!d.rules.enumerations && { enumeration: MARK }),
            clues: [
              ...own.clues.map((clue) => ({
                ...clue,
                from: { name: MARK, version: MARK, at: MARK },
                ignoredWarnings: [MARK],
                parts:
                  clue.id === shown
                    ? clue.parts.map((part) =>
                        "ref" in part ? { ...part, was: MARK } : part,
                      )
                    : [{ t: MARK }],
              })),
              {
                id: `${MARK}-${letters}`,
                parts: [{ t: MARK }],
                source: "suggested",
                accepted: false,
              },
            ],
          },
        ];
      });
      return {
        ...d,
        notes: MARK,
        meta: {
          ...d.meta,
          editor: MARK,
          date: MARK,
        },
        kept: {
          from: "ipuz",
          fields: { [MARK]: MARK },
          squares: { "0/0": { solution: MARK } },
        },
        grid: {
          ...d.grid,
          squares: d.grid.squares.map((s) =>
            s.kind === "open" && s.shade !== undefined
              ? { ...s, shade: MARK }
              : s,
          ),
        },
        answers: {
          ...(Object.fromEntries(answers) as StudioDocument["answers"]),
          [MARK]: {
            answer: MARK,
            clues: [
              {
                id: MARK,
                parts: [{ t: MARK }],
                source: "maker",
                accepted: true,
              },
            ],
            final: MARK,
            themeEntry: true,
          },
        },
        autofill: {
          ...d.autofill,
          excluded: [MARK],
          wordLists: refs,
          runs: Object.fromEntries(
            Object.entries(d.autofill.runs).map(([n, r]) => [
              n,
              { ...r, at: MARK, engine: MARK, wordLists: refs },
            ]),
          ),
        },
      };
    };
    fc.assert(
      fc.property(finished, (d) => {
        const private_ = planted(d);
        expect(validate(private_)).toEqual([]);
        for (const other of [private_, strange(private_)]) {
          const out = compile(other);
          expect(out).toStrictEqual(compile(d));
          expect(JSON.stringify(out)).not.toContain(MARK);
        }
      }),
      RUNS,
    );
  });
});
