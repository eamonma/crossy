// A replay asked through everything a maker has: the session, the port's messages and the filler,
// for a fill of an area, a grid with theme entries, and a grid that autofill made.
import { describe, expect, it } from "vitest";
import {
  TraceCode,
  createAutofillSession,
  createSearchedPuzzles,
} from "@crossy/studio-desk";
import {
  drawn,
  fakePreferences,
  fakeServices,
  fakeStudio,
  testClock,
} from "../../contracts/fakes";
import type { EndedRun } from "../../contracts";
import { smallFill } from "../../fill/hostWorker.test-util";
import { Replay } from "./replay";
import { Run } from "./run";

const WORDS =
  "CAT COT COB CAB CAR COW CUT ACE AGE AIR ALE ANT APE ARE ART ATE AWE TAB TAN TAR TEA TED TEN TIE TIN TOE TON TOW OAR OAT ODE OLD ONE ORE OUR OWE OWN BAT BEE BET BIT BOA EAR EAT EEL EGG ELK END ERA EVE EYE NET NOT NOR NOW RAN RAT RED ROT ROW RUB RUE WAR WED WET WIN WON".split(
    " ",
  );

async function filled(rows: string[], theme: string[] = [], area?: number[]) {
  const studio = fakeStudio(drawn(rows, { symmetry: "rotational" }));
  for (const answer of theme) studio.run({ type: "addThemeEntry", answer });
  const session = createAutofillSession({
    studio,
    fill: smallFill(WORDS),
    searched: createSearchedPuzzles(null),
    preferences: fakePreferences(),
    ownWords: fakeServices().ownWords,
    clock: testClock(Date.now),
    newSeed: () => 1,
  });
  const close = session.open();
  await until(() => session.survey.read().status === "ready");
  if (theme.length > 0) session.build();
  else session.start(area === undefined ? {} : { squares: area });
  await until(() => session.run.read().status === "ended");
  const run = session.run.read() as EndedRun;
  expect(run.ending).toBe("filled");
  const { shape } = studio.read().view.slices;
  const own = new Map(
    [...rows.join("")].flatMap((c, i) =>
      /[A-Z]/.test(c) ? [[i, c] as const] : [],
    ),
  );
  const replay = new Replay(
    new Run(shape, run.trace, {
      own,
      area: run.squares,
    }),
    { ask: session.explainStep, still: true },
  );
  return { replay, session, studio, close };
}
const until = async (seen: () => boolean) => {
  for (let i = 0; i < 400 && !seen(); i++)
    await new Promise((done) => setTimeout(done, 5));
  expect(seen()).toBe(true);
};

describe("why, asked of the filler that ran", () => {
  it.each([
    ["a whole grid", ["...", "...", "..."], [], undefined],
    [
      "a grid with an entry of the maker's",
      ["CAT", "...", "..."],
      [],
      undefined,
    ],
    ["an area", ["...", "...", "..."], [], [0, 1, 2]],
    ["a grid it made", ["...", "...", "..."], ["CAT"], undefined],
    ["one it made round a word", ["TEB", "...", "..."], ["TEB"], undefined],
    ["one it made round letters", ["...", ".R.", "..."], ["CAT"], undefined],
  ])(
    "%s: every step is told, and agrees with the record",
    async (_, rows, theme, area) => {
      const { replay, close } = await filled(rows, theme, area);
      const { run, state } = replay;
      let told = 0;
      while (!state.read().over) {
        replay.hop(1);
        const { step } = state.read().moment;
        const code = run.codeAt(step);
        const asks =
          !run.isBuild(step) &&
          (
            [TraceCode.Pick, TraceCode.Try, TraceCode.Dead] as number[]
          ).includes(code);
        if (!asks) continue;
        await until(() => !state.read().asking);
        expect(state.read().answer, state.read().sentence).not.toBeNull();
        told++;
      }
      expect(told).toBeGreaterThan(0);
      close();
    },
  );

  it("shows what was in the grid from before the first step to the last", async () => {
    const { replay, studio, close } = await filled(
      ["TEB", "...", "..."],
      ["TEB"],
    );
    const { state, run } = replay;
    expect(state.read().sentence).toBe(
      "Autofill starts with the letters and black squares that stay.",
    );
    const said: string[] = [];
    while (!state.read().over) {
      expect([...run.own].map(([, letter]) => letter).join("")).toBe("TEB");
      replay.hop(1);
      said.push(state.read().sentence);
    }
    expect(said).not.toContain("TEB goes in.");
    expect(said).not.toContain("TEB comes out.");
    expect(studio.read().view.entries[0]!.letters).toBe("TEB");
    close();
  });

  it("says nothing of a run that is not the last one", async () => {
    const { session, close } = await filled(["...", "...", "..."]);
    const question = { decided: [], entry: 0, limit: 5 };
    expect((await session.explainStep(question))!.words.length).toBe(5);
    const asked = session.explainStep(question);
    session.start();
    expect(await asked).toBeNull();
    close();
  });
});
