// A replay on runs that really happened: what it says, where it stops, what the grid shows, and what
// it asks the filler. The word list is the shipped one, so every answer is held to the record.
import { describe, expect, it, vi } from "vitest";
import type {
  BuildResult,
  FillRequest,
  StepAnswer,
  StepQuestion,
} from "../../contracts";
import { explainShipped } from "../../fill/shipped.test-util";
import { builtGrid, madeRequest } from "../../autofill/placing";
import { BuildCode, TraceCode } from "../../fill/players";
import { recordedRun } from "../recorded/runs.test-util";
import type { RunName } from "../recorded/runs.test-util";
import { hardest } from "./hardest";
import { paceOf } from "./pace";
import { pictureOf } from "./picture";
import { Replay } from "./replay";
import { Run } from "./run";

const NAMES: readonly RunName[] = [
  "small",
  "fifteen",
  "twentyOne",
  "buildEleven",
  "buildFifteen",
];
const words = {
  wordLists: [],
  minScore: 50,
  excluded: [],
  ownWords: 0,
  // The runs were recorded before crude words were set apart.
  crude: true,
};
function runOf(name: RunName) {
  const { pattern, chunks, themeEntries, result } = recordedRun(name);
  const shape = { cols: pattern[0]!.length, rows: pattern.length };
  const run = new Run(shape, { chunks: chunks.map(({ chunk }) => chunk) });
  const built =
    "patterns" in result
      ? builtGrid(result as BuildResult, themeEntries)
      : null;
  const asked: Omit<FillRequest, "requestId"> =
    built !== null
      ? madeRequest(built, {
          ...words,
          size: shape.cols,
          themeEntries,
          symmetry: "rotational",
        })
      : { ...words, pattern, locked: [] };
  return { run, asked, result };
}
const never = () => new Promise<StepAnswer | null>(() => {});
const open = (
  name: RunName,
  { still = false, asks = false }: { still?: boolean; asks?: boolean } = {},
) => {
  const { run, asked } = runOf(name);
  const ask = vi.fn(async (question: StepQuestion) =>
    explainShipped({ ...asked, ...question, requestId: "" }),
  );
  const replay = new Replay(run, { ask: asks ? ask : never, still });
  const settled = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  };
  return { run, replay, ask, settled, now: () => replay.state.read() };
};
const letters = (codes: ArrayLike<number>) =>
  Array.from(codes, (code) => (code === 0 ? "" : String.fromCharCode(code)));
/** Play to the end, a frame at a time. */
function watch(replay: Replay) {
  const said: string[] = [];
  const stop = replay.state.subscribe(() => {
    const { sentence } = replay.state.read();
    if (sentence !== said.at(-1)) said.push(sentence);
  });
  let ms = 0;
  for (; !replay.state.read().over && ms < 200_000; ms += 16) replay.tick(16);
  stop();
  return { ms, said };
}

describe("the pace of a replay", () => {
  it.each(NAMES)("leaves no step of %s out, and none out of order", (name) => {
    const { run } = runOf(name);
    const { due, cost, ms } = paceOf(run);
    for (let s = 0; s < run.steps; s++)
      expect(due[s + 1]!).toBeGreaterThanOrEqual(due[s]!);
    // Only what says nothing takes no time.
    cost.forEach((c, s) => {
      const end = !run.isBuild(s) && run.codeAt(s) === TraceCode.End;
      if (run.says(s) && !end) expect(c).toBeGreaterThan(0);
    });
    expect(ms).toBeLessThan(90_000);
  });

  it("cuts the fast stretches for someone who asked for less motion", () => {
    const { run } = runOf("twentyOne");
    expect(paceOf(run, { cut: true }).ms).toBeLessThan(paceOf(run).ms);
    expect(paceOf(run, { cut: true }).cost).toContain(0);
  });
});

describe.each(NAMES)("the replay of %s", (name) => {
  it("ends on the grid that was found, having said how", () => {
    const { result } = runOf(name);
    const { replay, now } = open(name);
    const { said } = watch(replay);
    expect(said.at(-1)).toBe("Every entry is filled.");
    expect(now()).toMatchObject({ over: true, playing: false });
    const shown = letters(replay.view.letter);
    const squares =
      "squares" in result
        ? result.squares
        : [...result.pattern!.join("")].flatMap((c, i) =>
            c === "#" ? [] : [[i, c] as const],
          );
    for (const [square, letter] of squares) expect(shown[square]).toBe(letter);
  });

  it("is at the same place however it got there", () => {
    const { run, replay, now } = open(name);
    const places = [0, 1, run.lead, run.lead + 1, run.steps >> 1, run.steps];
    for (const to of [...places, ...places.reverse()]) {
      replay.holdAt(to);
      const { before, after } = now().moment;
      expect(now().moment.step).toBe(to - 1);
      const there = run.after(to);
      expect(after).toEqual(there.after);
      expect(before).toEqual(there.before);
    }
  });

  it("says which entry is the hardest by the rule the search used", () => {
    const { run } = runOf(name);
    for (let s = run.lead; s < run.steps; s++) {
      if (run.codeAt(s) !== TraceCode.Pick) continue;
      const moment = run.after(s + 1);
      if (moment.part !== "fill") throw new Error("not the fill");
      const { slot } = run.fill!.stepAt(moment.at);
      expect(hardest(run, moment.before)[0]!.slot, `step ${s}`).toBe(slot);
    }
  });
});

describe("a replay in hand", () => {
  it("goes a step on and a step back, past what says nothing", () => {
    const { run, replay, now } = open("fifteen");
    const seen: string[] = [];
    while (!now().over) {
      replay.hop(1);
      seen.push(now().sentence);
      expect(now().playing).toBe(false);
      expect(now().sentence).not.toBe("");
      expect(run.says(now().moment.step)).toBe(true);
    }
    while (now().moment.step >= 0) {
      expect(now().sentence).toBe(seen.pop());
      replay.hop(-1);
    }
    expect(now().sentence).toMatch(/^\d+ entries are left to fill\.$/);
  });

  it("goes to the next word that failed, and the one before", () => {
    const { run, replay, now } = open("fifteen");
    replay.hopToDead(1);
    const first = now();
    expect(run.codeAt(first.moment.step)).toBe(TraceCode.Dead);
    expect(first.sentence).toMatch(
      /^With [A-Z]+ at \d+\s(Across|Down), \d+\s(Across|Down) can.t be filled\.$/,
    );
    replay.hopToDead(1);
    expect(now().moment.step).toBeGreaterThan(first.moment.step);
    replay.hopToDead(-1);
    expect(now().moment.step).toBe(first.moment.step);
    // There is none before the first, so it stays.
    replay.hopToDead(-1);
    expect(now().moment.step).toBe(first.moment.step);
  });

  it("goes to a grid pattern that was given up", () => {
    const { run, replay, now } = open("buildFifteen");
    replay.hopToDead(1);
    expect(run.isBuild(now().moment.step)).toBe(true);
    expect(run.codeAt(now().moment.step)).toBe(BuildCode.GaveUp);
  });

  it("follows a pointer, and lands on a step that says something", () => {
    const { run, replay, now } = open("twentyOne");
    let quiet = 0;
    while (run.says(quiet)) quiet++;
    replay.drag(quiet + 1);
    expect(now().moment.step).toBe(quiet);
    replay.tick(5000);
    expect(now().moment.step).toBe(quiet);
    replay.drop();
    expect(now().moment.step).toBeGreaterThan(quiet);
    expect(run.says(now().moment.step)).toBe(true);
    // It was playing, and goes on.
    replay.tick(6000);
    replay.tick(6000);
    expect(now().moment.step).toBeGreaterThan(quiet + 1);
  });

  it("goes on from where it is held, and from the start once it is over", () => {
    const { run, replay, now } = open("small");
    replay.holdAt(run.steps - 1);
    replay.play();
    expect(now()).toMatchObject({ playing: true, over: false });
    watch(replay);
    expect(now().over).toBe(true);
    replay.toggle();
    expect(now()).toMatchObject({ playing: true, over: false });
    expect(now().moment.step).toBe(-1);
  });

  it("follows one entry: only the steps about that entry", () => {
    const { run, replay, now } = open("fifteen");
    replay.hop(1);
    const { slot } = run.fill!.stepAt(0);
    replay.follow(slot);
    expect(now()).toMatchObject({ playing: false, following: { slot } });
    for (let i = 0; i < 4 && !now().over; i++) {
      replay.hop(1);
      if (now().over) break;
      const step = run.fill!.stepAt(now().moment.step);
      expect([step.slot, step.dead]).toContain(slot);
    }
    replay.follow(slot);
    expect(now().following).toBeNull();
  });

  it("follows the entry through a square, then the one that crosses there", () => {
    const { run, replay, now } = open("fifteen");
    const [across, down] = run.fill!.slotsAt(0);
    replay.followAt(0);
    expect(now().following!.slot).toBe(across);
    replay.followAt(0);
    expect(now().following!.slot).toBe(down);
    // A black square has none.
    replay.followAt(4);
    expect(now().following!.slot).toBe(down);
  });

  it("with less motion it starts held, and playing goes from step to step", () => {
    const { run, replay, now } = open("twentyOne", { still: true });
    expect(now().playing).toBe(false);
    replay.tick(5000);
    expect(now().moment.step).toBe(-1);
    replay.play();
    let skipped = 0;
    for (let ms = 0; !now().over && ms < 200_000; ms += 16) {
      replay.tick(16);
      expect(now().fast).toBe(false);
      skipped = Math.max(skipped, now().skipped);
      // Every ease is over at once.
      const { letters: wanted } = replay.view.picture;
      if (now().skipped > 0)
        expect([...replay.view.now.ink]).toEqual(
          Array.from(wanted, (code) => (code === 0 ? 0 : 1)),
        );
    }
    expect(now().moment.step).toBe(run.steps - 1);
    expect(skipped).toBeGreaterThan(3);
  });
});

describe("why", () => {
  it("is asked once a step is held, and never while it is dragged", async () => {
    const { run, replay, ask, settled, now } = open("fifteen", { asks: true });
    await settled();
    const ahead = ask.mock.calls.length;
    // The failures there will be time to read are asked about before they are shown.
    expect(ahead).toBeGreaterThan(0);
    replay.drag(1);
    replay.drag(3);
    await settled();
    expect(ask).toHaveBeenCalledTimes(ahead);
    replay.drop();
    replay.hop(1);
    while (run.codeAt(now().moment.step) !== TraceCode.Try) replay.hop(1);
    expect(now()).toMatchObject({ asking: true, answer: null });
    await settled();
    expect(now().asking).toBe(false);
    expect(now().answer!.words.length).toBeGreaterThan(0);
    const asked = ask.mock.calls.length;
    replay.hop(-1);
    replay.hop(1);
    await settled();
    // The step before was new. This one is known.
    expect(ask.mock.calls.length).toBeLessThanOrEqual(asked + 1);
  });

  it.each(["fifteen", "twentyOne", "buildFifteen"] as const)(
    "every failure of %s it is held at is explained, and drawn on the way",
    async (name) => {
      const { run, replay, settled, now } = open(name, { asks: true });
      let seen = 0;
      for (let last = -1; seen < 25; last = now().moment.step) {
        replay.hopToDead(1);
        if (now().moment.step === last) break;
        const { moment } = now();
        if (moment.part === "build") continue;
        await settled();
        seen++;
        const step = run.fill!.stepAt(moment.at);
        const { cause } = now().answer!;
        expect(cause).toMatchObject({
          dead: step.dead,
          via: step.via,
          square: step.square,
        });
        const { counts, dead } = replay.view.picture;
        expect(dead).toEqual(run.fill!.open.slots[step.dead]!.squares);
        if (step.square < 0) continue;
        expect(counts.at(-1)).toMatchObject({
          square: step.square,
          to: 0,
          kind: "none",
        });
        // A count is never written over a letter or over another.
        const places = counts.map(({ square }) => square);
        expect(new Set(places).size).toBe(places.length);
        for (const q of places.slice(0, -1))
          expect(replay.view.picture.letters[q]).toBe(0);
      }
      expect(seen).toBeGreaterThan(2);
    },
  );

  it("an answer about some other run is not shown", async () => {
    const { run } = runOf("fifteen");
    const replay = new Replay(run, {
      ask: async () => ({ counts: [1, 2, 3], words: [], cause: null }),
    });
    replay.hop(1);
    for (let i = 0; i < 40; i++) await Promise.resolve();
    expect(replay.state.read()).toMatchObject({ asking: false, answer: null });
  });
});

describe("what the grid shows", () => {
  it("counts the words down in each crossing entry a word changes", () => {
    const { run } = runOf("fifteen");
    let step = 0;
    while (run.codeAt(step) !== TraceCode.Try) step++;
    const moment = run.after(step + 1);
    const { hand, counts, written } = pictureOf(run, moment);
    const { slot } = run.fill!.stepAt(step);
    expect(hand).toEqual(run.fill!.open.slots[slot]!.squares);
    expect(written).toBe(true);
    expect(counts.length).toBeGreaterThan(1);
    for (const { square, from, to } of counts) {
      expect(hand).not.toContain(square);
      const crossing = run
        .fill!.slotsAt(square)
        .find((other) => run.fill!.crossings(slot).includes(other))!;
      if (moment.part !== "fill") throw new Error("not the fill");
      expect(from).toBe(moment.before.counts[crossing]);
      expect(to).toBe(moment.after.counts[crossing]);
    }
  });

  it("while a grid is made: theme entries, black squares, and the entry that failed most", () => {
    const { run } = runOf("buildFifteen");
    const themes = run.build!.open.themeEntries;
    for (let step = 0; step < run.lead; step++) {
      const moment = run.after(step + 1);
      if (moment.part !== "build") throw new Error("not the build");
      const { letters: codes, black, dead } = pictureOf(run, moment);
      moment.after.places.forEach((place, i) => {
        if (place === null) return;
        const held = run
          .build!.squaresOf(i, place)
          .map((q) => String.fromCharCode(codes[q]!));
        expect(held.join("")).toBe(themes[i]);
      });
      expect(black).toBe(moment.after.black);
      for (const q of dead) expect(black[q]).toBe(0);
    }
  });
});
