// An ending, with a model that says what each test wants of it: what it is asked, what is kept of its answers, and
// that nothing it says can do more than leave a puzzle without one.
import { describe, expect, it } from "vitest";
import { NEW_WORK } from "../work";
import type { Reading, Work } from "../work";
import { ASKED, ROWS, testBoard } from "../testBoard";
import type { ModelCall, ModelReply } from "../ports";
import {
  NEW_ENDING,
  runEndingStep,
  sheetSvg,
  subjectOf,
  timesOf,
} from "./index";
import type { EndingWork, Subject } from "./index";

const READING: Reading = {
  verdict: "make",
  names: [],
  title: "Field Work",
  idea: "Everything here has mud on its boots.",
  turned: null,
  words: [{ written: "scarecrow", letters: "SCARECROW" }],
  leftOut: [],
};
async function finished(reading: Partial<Reading> = {}): Promise<Work> {
  const board = await testBoard();
  const choices = board.entries.flatMap(({ id }) =>
    [0, 1].map((rank) => ({
      ...{ key: `${id}.${rank}`, id, rank, text: `clue ${id} ${rank}` },
      ...{ faults: [], doubts: 0, got: null },
    })),
  );
  return {
    ...NEW_WORK,
    next: "done",
    reading: { ...READING, ...reading },
    board,
    choices,
    picked: Object.fromEntries(board.entries.map(({ id }) => [id, `${id}.1`])),
  };
}
const subject = async (
  reading: Partial<Reading> = {},
  kept = false,
): Promise<Subject> =>
  subjectOf({ words: ASKED.words, kept }, await finished(reading))!;

const idea = (more: object = {}) => ({
  name: "Crow Takes Fright",
  because: "SCARECROW runs across the middle",
  happens: "A black square opens its eyes, sees SCARECROW and hides.",
  spells: "",
  ...more,
});
const IDEAS = {
  payoffs: [idea(), idea({ name: "Two" }), idea({ name: "Three" })],
};
const show = (turn: number) => ({
  props: [
    {
      id: "hat",
      at: [1, 1],
      shapes: [{ path: "M0 0 L1 0 Z", color: "#333333" }],
    },
  ],
  events: [1, 2, 3, 4].map((at) => ({ at, who: "letters", turn })),
  home: 6,
  still: 5,
});

type Said = Partial<ModelReply> | object | string;
/** Each call's answers, first to last. */
function tools(
  says: Partial<Record<"ideas" | "stage" | "again", readonly Said[]>> = {},
  limits = { ms: 60_000, usd: 1 },
) {
  const calls: ModelCall[] = [];
  const counts: Record<string, number> = {};
  const usual = { ideas: [IDEAS], stage: [show(10)], again: [show(20)] };
  let ms = 0;
  return {
    calls,
    made: {
      model: {
        most: () => 0.3,
        ask: (call: ModelCall): Promise<ModelReply> => {
          calls.push(call);
          const task = call.task as keyof typeof usual;
          const all = says[task] ?? usual[task];
          const nth = (counts[task] = (counts[task] ?? -1) + 1);
          const said = all[Math.min(nth, all.length - 1)]!;
          const reply: ModelReply = {
            ...{ ended: "done", tokensIn: 9, tokensCached: 0, tokensOut: 9 },
            ...{
              usd: 0.1,
              text: typeof said === "string" ? said : JSON.stringify(said),
            },
          };
          return Promise.resolve(
            typeof said === "object" && "ended" in said
              ? { ...reply, ...said }
              : reply,
          );
        },
      },
      stills: {
        draw: () =>
          Promise.resolve({ png: "c3RpbGxz" } as { png: string } | null),
      },
      clock: () => (ms += 5),
      limits,
    },
  };
}
async function run(
  given: Subject,
  { made }: Pick<ReturnType<typeof tools>, "made">,
): Promise<EndingWork> {
  let work = NEW_ENDING;
  for (let i = 0; work.next !== "done"; i += 1) {
    if (i > 5) throw new Error("it never ends");
    // As one that is saved after each step and taken up by another.
    work = JSON.parse(
      JSON.stringify(await runEndingStep(given, work, made)),
    ) as EndingWork;
  }
  return work;
}

describe("what an ending is made from", () => {
  it("the puzzle, with the clue that was printed for each answer", async () => {
    const { answers, rows, title, about, words } = await subject();
    expect({ rows, title, about, words }).toEqual({
      rows: ROWS,
      title: "Field Work",
      about: READING.idea,
      words: ASKED.words,
    });
    expect(answers[0]).toEqual({
      letters: "BANG",
      cells: [0, 1, 2, 3],
      clue: "clue 1A 1",
    });
  });

  it("INV-6: not the words when Slop turned them, they are kept, or they name somebody", async () => {
    for (const given of [
      await subject({ verdict: "turn", turned: "It is about farms now." }),
      await subject({}, true),
      await subject({ names: ["Gary Pellman"] }),
    ]) {
      expect(given.words).toBeNull();
      const { calls, made } = tools();
      await run(given, { made });
      expect(calls).toHaveLength(3);
      for (const { system, user } of calls) {
        expect(user).not.toContain(ASKED.words);
        expect(user).not.toMatch(/They typed|Gary|Pellman/);
        expect(system).not.toContain(ASKED.words);
        expect(user).toContain("Field Work");
      }
    }
  });

  it("nothing where there is no board", () => {
    expect(subjectOf({ words: "x", kept: false }, NEW_WORK)).toBeNull();
  });
});

describe("thinking of an ending and staging it", () => {
  it("is three calls: ideas, the best one staged, and staged again with a look at it", async () => {
    const { calls, made } = tools();
    const work = await run(await subject(), { made });
    expect(calls.map(({ task }) => task)).toEqual(["ideas", "stage", "again"]);
    expect(calls[0]!.user).toContain(`They typed: ${ASKED.words}`);
    expect(calls[1]!.user).toContain(
      "SCARECROW: row 5 column 0 to row 5 column 8",
    );
    expect(calls[1]!.user).toContain("Crow Takes Fright. From: SCARECROW runs");
    expect(calls[1]!.pictures).toBeUndefined();
    // Its own show as it wrote it, so that it knows its props.
    expect(calls[2]!.user).toContain(JSON.stringify(show(10)));
    expect(calls[2]!.user).toContain("could not do: nothing");
    expect(calls[2]!.pictures).toEqual([{ png: "c3RpbGxz" }]);
    expect(work.show!.events[0]).toMatchObject({ turn: 20 });
    expect(work.show!.still).toBe(5);
    expect(work.calls.map(({ step, usd }) => [step, usd])).toEqual([
      ["ideas", 0.1],
      ["stage", 0.1],
      ["again", 0.1],
    ]);
    expect(work.missed).toBeNull();
  });

  it("the first show stands when the second cannot be read, is refused, or has no stills to go by", async () => {
    for (const again of [
      ["no show at all"],
      [{ props: [], events: [], home: 5 }],
      [{ ended: "refused" }],
      [{ ended: "dropped" }],
    ] as const) {
      const { made } = tools({ again });
      const work = await run(await subject(), { made });
      expect(work.show!.events[0]).toMatchObject({ turn: 10 });
      expect(work.missed).not.toBeNull();
    }
    const { calls, made } = tools();
    made.stills.draw = () => Promise.resolve(null);
    const work = await run(await subject(), { made });
    expect(work.show!.events[0]).toMatchObject({ turn: 10 });
    expect(calls).toHaveLength(2);
  });

  it("with neither there is no ending, and that is all", async () => {
    for (const says of [
      { ideas: ["nothing comes to mind"] },
      { ideas: [{ ended: "refused" }] },
      { stage: ["a show"] },
      { stage: [{ ended: "refused" }] },
    ] as const) {
      const work = await run(await subject(), tools(says));
      expect(work.show).toBeNull();
      expect(work.missed).toMatch(/^[a-zA-Z]+$/);
    }
  });

  it("a call that drops, or says nothing that can be read, is tried once more", async () => {
    const { calls, made } = tools({ stage: [{ ended: "dropped" }, show(30)] });
    await run(await subject(), { made });
    expect(calls.map(({ task }) => task)).toEqual([
      "ideas",
      "stage",
      "stage",
      "again",
    ]);
  });

  it("the director is told what the stage could not do", async () => {
    const bad = show(10);
    bad.events.push({ at: 5, who: "letter 0 4", turn: 3 });
    const { calls, made } = tools({ stage: [bad] });
    await run(await subject(), { made });
    expect(calls[2]!.user).toContain('could not do: nobody is "letter 0 4"');
  });

  it("no call is begun that could go past what an ending may use", async () => {
    const { calls, made } = tools({}, { ms: 60_000, usd: 0.45 });
    const work = await run(await subject(), { made });
    expect(calls.map(({ task }) => task)).toEqual(["ideas", "stage"]);
    expect(work.missed).toBe("overBudget");
    expect(work.show!.events[0]).toMatchObject({ turn: 10 });
  });
});

describe("a line that the letters spell", () => {
  const chosen = async (...spells: string[]): Promise<string | undefined> => {
    const { made } = tools({
      ideas: [{ payoffs: spells.map((line) => idea({ spells: line })) }],
    });
    return (await runEndingStep(await subject(), NEW_ENDING, made)).ideas[0]
      ?.spells;
  };
  it("has its letters in the grid, each square once", async () => {
    expect(await chosen("CROW GONE", "")).toBe("CROW GONE");
    // No Z, and one H too many.
    expect(await chosen("ZZZ", "")).toBe("");
    expect(await chosen("HHHHHHH", "")).toBe("");
  });
  it("passes the same check as a title: no answer, no name, and not too long", async () => {
    expect(await chosen("THE SCARECROW RAN", "")).toBe("");
    expect(await chosen("BANG", "")).toBe("");
    const { made } = tools({
      ideas: [{ payoffs: [idea({ spells: "TO EVAN" })] }],
    });
    const work = await runEndingStep(
      await subject({ names: ["Evan Grabe"] }),
      NEW_ENDING,
      made,
    );
    expect(work).toMatchObject({ next: "done", missed: "noIdeaCanBeStaged" });
  });
});

describe("the sheet of stills", () => {
  it("is twenty, from before anything happens to the way home", async () => {
    const work = await run(await subject(), tools());
    const times = timesOf(work.show!);
    expect(times).toHaveLength(20);
    expect(times[0]).toBe(0.9);
    expect(times.at(-2)!).toBeLessThanOrEqual(6.15);
    expect(times.at(-1)!).toBeGreaterThan(6);
    const svg = sheetSvg(work.show!, ROWS);
    expect(svg.match(/ s<\/text>/g)).toHaveLength(20);
    expect(svg).toContain(">0.9 s<");
  });
});
