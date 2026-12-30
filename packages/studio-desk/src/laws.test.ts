// The rules every command keeps (design/studio/DESK.md), tried on made-up puzzles from made-up places:
// no press is silent, and a command that is on changes something.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Lexicon, survey } from "@crossy/fill";
import { apply } from "@crossy/studio";
import type { StudioDocument } from "@crossy/protocol/studio";
import { gridActions } from "./actions/gridActions";
import { puzzleActions } from "./actions/puzzleActions";
import { entryAsk } from "./board/asking";
import { boardInput } from "./board/input";
import { cluesShown } from "./clues/view";
import type {
  Command,
  DeskAction,
  DeskContext,
  SessionState,
} from "./contracts";
import { createDesk } from "./desk";
import { themeEntriesOf } from "./autofill/request";
import { createHand, handActions } from "./hand";
import { createOwnWords } from "./kept/ownWords";
import { createSearchedPuzzles } from "./kept/searched";
import {
  drawn,
  fakeChoices,
  fakeFill,
  fakeStudio,
  newIds,
  testClock,
} from "./testing";

const SIDE = 4;
const RUNS = { numRuns: 400 };
const square = fc.integer({ min: 0, max: SIDE * SIDE - 1 });
const squares = fc.uniqueArray(square, { minLength: 1, maxLength: 5 });
const rowOf = (...drawn: string[]): fc.Arbitrary<string> =>
  fc.stringOf(fc.constantFrom(...drawn), { minLength: SIDE, maxLength: SIDE });
/** Half empty, nearly filled, filled: some commands have a last thing to do, or nothing. */
const rows = fc.oneof(
  ...[
    rowOf("A", "B", ".", ".", "#"),
    rowOf("A", "B", "A", "B", "A", "B", "A", "B", ".", "#"),
    rowOf("A", "B", "#"),
  ].map((row) => fc.array(row, { minLength: SIDE, maxLength: SIDE })),
);
const word = fc.constantFrom("ABA", "AAB", "BAAB", "ABBA", "BA");

/** What gives a made-up grid its locks, suggestions, marks, theme entries and clues. */
const touch: fc.Arbitrary<Command> = fc.oneof(
  fc.record({
    type: fc.constantFrom("lock" as const, "accept" as const),
    squares,
  }),
  fc.record({
    type: fc.constant("suggest" as const),
    squares,
    values: fc.constant(["A", "B", "A", "B", "A"]),
    run: fc.constant({
      at: "2026-12-30T00:00:00Z",
      engine: "test 1",
      seed: 1,
      wordLists: [],
      minScore: 50,
      ownWords: 0,
    }),
    blocks: fc.uniqueArray(square, { maxLength: 2 }),
  }),
  fc.record({
    type: fc.constantFrom("setCircle" as const, "setVoid" as const),
    squares,
    on: fc.constant(true),
  }),
  fc.record({
    type: fc.constant("addThemeEntry" as const),
    answer: word,
  }),
  fc.record({ type: fc.constant("exclude" as const), word }),
  fc.record({
    type: fc.constant("addClue" as const),
    letters: word,
    clue: fc.record({
      id: fc.constantFrom("c1", "c2"),
      parts: fc.constantFrom([{ t: "Pet" }], [{ t: "*Pet" }]),
      source: fc.constant("maker" as const),
    }),
  }),
);
const document: fc.Arbitrary<StudioDocument> = fc
  .record({
    rows,
    symmetry: fc.constantFrom(
      "none" as const,
      "rotational" as const,
      "quarterTurn" as const,
    ),
    touches: fc.array(touch, { maxLength: 6 }),
  })
  .map(({ rows, symmetry, touches }) =>
    touches.reduce(apply, drawn(rows, { symmetry })),
  );
const session: fc.Arbitrary<Partial<SessionState>> = fc
  .record({
    cursor: square,
    to: square,
    direction: fc.constantFrom("across" as const, "down" as const),
    tool: fc.constantFrom("select" as const, "blackSquares" as const),
    withArea: fc.boolean(),
    selecting: fc.boolean(),
  })
  .map(({ cursor, to, direction, tool, withArea, selecting }) => {
    if (!withArea) return { cursor, direction, tool };
    const area = Array.from({ length: SIDE * SIDE }, (_, s) => s).filter(
      (s) =>
        between(s % SIDE, cursor % SIDE, to % SIDE) &&
        between(
          Math.floor(s / SIDE),
          Math.floor(cursor / SIDE),
          Math.floor(to / SIDE),
        ),
    );
    return {
      cursor,
      direction,
      tool,
      selecting,
      area: { anchor: cursor, focus: to, squares: area },
    };
  });
const between = (n: number, a: number, b: number): boolean =>
  n >= Math.min(a, b) && n <= Math.max(a, b);

const settled = async (): Promise<void> => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

const lexicon = Lexicon.fromEntries(
  ["ABA", "AAB", "BAAB", "ABBA"].map((word) => [word, 50]),
);
const fill = {
  ...fakeFill(),
  survey: (request: Parameters<typeof survey>[1]) =>
    Promise.resolve(survey(lexicon, request)),
};

function setUp(
  of: StudioDocument,
  at: Partial<SessionState>,
  { editable = true, lifted = false } = {},
) {
  const store = fakeStudio(of, { now: () => 0 });
  // One step to take back and one to put back.
  for (const title of ["One", "Two"])
    store.run({ type: "setMeta", meta: { title } });
  store.undo();
  store.session.set(at);
  store.setEditable(editable);
  const shown: string[] = [];
  const ownWords = createOwnWords(null);
  const desk = createDesk({
    store,
    fill,
    searched: createSearchedPuzzles(null),
    preferences: fakeChoices(),
    ownWords,
    clock: testClock(),
    newSeed: () => 1,
  });
  const { studio, autofill } = desk;
  const hand = createHand(studio, newIds());
  if (lifted) hand.lift(themeEntriesOf(of)[0] ?? "");
  const context: DeskContext = {
    studio,
    services: { autofill, ownWords, newId: newIds() },
    layout: { show: (panel) => void shown.push(panel) },
  };
  /** Everything a press can change, as one value. */
  const everything = () => [
    store.read().document,
    JSON.stringify(store.session.read()),
    autofill.run.read(),
    ownWords.read(),
    hand.read(),
    shown.length,
    cluesShown(studio).view.read(),
    entryAsk(studio).wanted.read(),
    boardInput(studio).rebus.read(),
  ];
  return {
    ...desk,
    context,
    actions: [
      ...puzzleActions(desk.timeline),
      ...gridActions({ touch: () => true }),
      ...handActions(hand),
    ],
    open: desk.open,
    refused: () => desk.says.read().find(({ kind }) => kind === "refusal"),
    /** Whether doing it changed anything. */
    changes(run: () => void): boolean {
      const before = everything();
      run();
      return everything().some((part, i) => part !== before[i]);
    },
  };
}

/** Do one command on a puzzle of its own. Null when it does not belong there. */
async function tryOne(
  id: string,
  of: StudioDocument,
  at: Partial<SessionState>,
  lifted: boolean,
) {
  const it = setUp(of, at, { lifted });
  const close = it.open();
  await settled();
  const action: DeskAction = it.actions.find((a) => a.id === id)!;
  // Choosing what is chosen already: its mark says so.
  const chosen =
    id.startsWith("tool.") && action.checked?.(it.context) === true;
  let did = false;
  const changed =
    action.applies?.(it.context) !== false &&
    it.changes(() => {
      did = it.do(action, it.context);
    });
  const refused = it.refused();
  close();
  return action.applies?.(it.context) === false && !changed && !did
    ? null
    : { did, changed, refused, chosen };
}
const ids = setUp(drawn(["..", ".."]), {}).actions.map(({ id }) => id);

describe("every command", () => {
  it("that is on changes something, and one that is off says why", async () => {
    await fc.assert(
      fc.asyncProperty(
        document,
        session,
        fc.boolean(),
        async (of, at, lifted) => {
          for (const id of ids) {
            const one = await tryOne(id, of, at, lifted);
            if (one === null || one.chosen) continue;
            const { did, changed, refused } = one;
            if (!did) {
              expect(refused?.text, `${id} says why`).toBeTruthy();
              expect(changed, `${id} is off`).toBe(false);
            } else if (!changed)
              // On is a promise. Only a lock may keep it, and that is said, with a way on.
              expect(
                refused?.way,
                `${id} is on and does nothing`,
              ).toBeDefined();
          }
        },
      ),
      RUNS,
    );
  });

  it("is tried by those puzzles", async () => {
    const ran = new Set<string>();
    const samples = fc.sample(fc.tuple(document, session), {
      seed: 1,
      numRuns: 600,
    });
    for (const [of, at] of samples)
      for (const id of ids)
        if (!ran.has(id) && (await tryOne(id, of, at, true))?.did === true)
          ran.add(id);
    // A search under way, one that ended, and an answer in two parts have tests of their own.
    expect(ids.filter((id) => !ran.has(id))).toEqual([
      "autofill.stop",
      "autofill.longer",
      "clues.see",
    ]);
  });

  it("changes nothing in a puzzle that is open elsewhere", async () => {
    await fc.assert(
      fc.asyncProperty(document, session, async (of, at) => {
        const it = setUp(of, at, { editable: false, lifted: true });
        const close = it.open();
        await settled();
        const was = it.studio.read().document;
        for (const action of it.actions)
          if (action.applies?.(it.context) !== false) it.do(action, it.context);
        expect(it.studio.read().document).toBe(was);
        close();
      }),
      { numRuns: 100 },
    );
  });
});

describe("every key that writes", () => {
  it("changes something, or something is said", () => {
    fc.assert(
      fc.property(
        document,
        session,
        fc.constantFrom("A", "B", "Z", "1", ".", " "),
        fc.boolean(),
        (of, at, key, editable) => {
          const it = setUp(of, at, { editable });
          const was = it.studio.read().document;
          const input = boardInput(it.studio);
          const changed = it.changes(() =>
            input.press(
              input.read({
                key,
                shiftKey: false,
                ctrlKey: false,
                metaKey: false,
                altKey: false,
              }) ?? [],
            ),
          );
          const { cursor, area } = it.studio.session.read();
          const { slices } = it.studio.read().view;
          // The last square of an entry, with that letter in it already: it is as asked.
          const asAsked =
            area === null && (slices.letters.get(cursor) ?? " ") === key;
          expect(changed || it.refused() !== undefined || asAsked).toBe(true);
          if (!editable) expect(it.studio.read().document).toBe(was);
        },
      ),
      { numRuns: 3000 },
    );
  });
});
