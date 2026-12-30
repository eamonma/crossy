// A step of a run, explained from the trace and the word list alone. Every answer is held to what
// the trace recorded: the words left by entry, which entry a word emptied, and where.
import { describe, expect, test } from "vitest";
import recorded from "../fixtures/recorded.json";
import { shippedList } from "../scripts/shippedList";
import { AutofillJob } from "./autofill";
import { BuildJob } from "./build";
import { TraceHistory } from "./history";
import { explainStep, type StepRequest } from "./step";
import { TraceCode, TracePlayer, type TraceChunk } from "./trace";
import type { FillRequest } from "./types";

const lex = shippedList().lexicon;
const grids = recorded.grids as Record<string, string[]>;
const asked = (pattern: readonly string[], minScore: number): FillRequest => ({
  requestId: "r",
  pattern,
  locked: [],
  wordLists: [],
  minScore,
  excluded: [],
  ownWords: 0,
});

/** A run's trace, stopped once it is this long. */
function traceOf(request: FillRequest, seed: number, most = Infinity) {
  const job = new AutofillJob(
    lex,
    { ...request, seed, budgetMs: 1e9, trace: true, everyMs: 0 },
    () => performance.now(),
  );
  const chunks: TraceChunk[] = [];
  let length = 0;
  const take = (said: ReturnType<typeof job.step>) => {
    for (const { trace } of said)
      if (trace) length += (chunks.push(trace), trace.records.length);
  };
  while (!job.done && length < most) take(job.step(20));
  take(job.stop());
  return chunks;
}

/** What the page asks about a step (apps/web, studio/motion). */
function question(
  history: TraceHistory,
  request: FillRequest,
  step: number,
): StepRequest {
  const { slot, word, code } = history.stepAt(step);
  const decided: StepRequest["decided"][number][] = [];
  for (let d = history.stateAfter(step).decided; d !== null; d = d.under)
    decided.unshift({
      entry: d.slot,
      word: history.words[d.word]!,
      out: d.out,
    });
  return {
    ...request,
    decided,
    entry: slot,
    ...(code === TraceCode.Dead && { failed: history.words[word]! }),
    limit: 12,
  };
}

const RUNS: [string, FillRequest, number, number][] = [
  ["a 15 by 15", asked(grids["tight15"]!, 50), 1, Infinity],
  ["one with theme entries", asked(grids["themed15"]!, 60), 1, 40_000],
  ["a 21 by 21", asked(grids["g21"]!, 60), 2, 60_000],
];

function check(history: TraceHistory, request: FillRequest, every: number) {
  let deads = 0;
  let longest = 0;
  for (let s = 0; s < history.steps; s++) {
    const step = history.stepAt(s);
    const { code, slot, dead, via, square } = step;
    const fails = code === TraceCode.Dead;
    if (!fails && code !== TraceCode.Pick && code !== TraceCode.Try) continue;
    // Every failure, and a share of the rest.
    if (s % (fails ? Math.ceil(every / 4) : every) !== 0) continue;
    const before = history.stateAfter(s);
    const from = performance.now();
    const answer = explainStep(lex, question(history, request, s));
    longest = Math.max(longest, performance.now() - from);
    expect(answer.counts, `counts at step ${s}`).toEqual([...before.counts]);
    expect(answer.words.length).toBe(Math.min(12, before.counts[slot]!));
    if (code === TraceCode.Pick) expect(before.counts[slot]).toBe(step.count);
    if (!fails) {
      expect(answer.cause).toBeNull();
      continue;
    }
    deads++;
    const cause = answer.cause!;
    expect([cause.dead, cause.via, cause.square], `step ${s}`).toEqual([
      dead,
      via,
      square,
    ]);
    // It ends at the entry left with none, and never says one had fewer words than it did.
    expect(cause.reach.at(-1)).toMatchObject({ entry: dead, after: 0 });
    for (const { entry, before: n, after } of cause.reach) {
      expect(n).toBe(before.counts[entry]);
      expect(after).toBeLessThan(n);
    }
    if (square < 0) {
      expect(cause.repeated).not.toBeNull();
      continue;
    }
    const [gives, needs] = cause.takes!;
    expect(gives).not.toBe(0);
    expect(needs).not.toBe(0);
    expect(gives & needs, "no letter both could have").toBe(0);
    const { squares, offsets } = history.open.slots[dead]!;
    const at = offsets[squares.indexOf(square)]!;
    expect(cause.last!.words.length).toBe(Math.min(6, cause.last!.count));
    for (const w of cause.last!.words)
      expect(needs & (1 << (w.charCodeAt(at) - 65))).not.toBe(0);
  }
  return { deads, longest };
}

describe("a step of a fill, explained", () => {
  for (const [name, request, seed, most] of RUNS)
    test(`every answer about ${name} agrees with its trace`, () => {
      const history = new TraceHistory(traceOf(request, seed, most));
      const every = Math.ceil(history.steps / 60);
      const { deads } = check(history, request, every);
      expect(deads).toBeGreaterThan(5);
    });

  test("and about the fill of a grid it made", () => {
    const themeEntries = ["EARLYBIRD", "NIGHTOWLS", "SUNRISE"];
    let now = 0;
    const job = new BuildJob(
      lex,
      {
        ...asked(Array<string>(11).fill(".".repeat(11)), 50),
        size: 11,
        themeEntries,
        symmetry: "rotational",
        budgetMs: 60_000,
        seed: 3,
        trace: true,
      },
      () => (now += 0.01),
    );
    const said = job.step(Infinity).at(-1)!;
    if (said.type !== "result" || said.pattern === null) throw new Error("no");
    const rows = said.pattern.map((row) => [...row.replace(/[A-Z]/g, ".")]);
    said.places!.forEach(({ row, col, dir }, i) =>
      [...themeEntries[i]!].forEach((letter, k) => {
        const down = dir === "down" ? k : 0;
        rows[row + down]![col + k - down] = letter;
      }),
    );
    const request = {
      ...asked(
        rows.map((row) => row.join("")),
        50,
      ),
      themeEntries,
    };
    check(new TraceHistory([said.trace!.fill!]), request, 3);
  });

  test("a word the run could not have used is refused", () => {
    const request = asked(["...", "...", "..."], 50);
    expect(() =>
      explainStep(lex, {
        ...request,
        decided: [{ entry: 0, word: "QQQ", out: false }],
        entry: 1,
        limit: 5,
      }),
    ).toThrow();
  });
});

describe("a finished trace, stood at anywhere", () => {
  const request = asked(grids["themed15"]!, 60);
  const chunks = traceOf(request, 1, 30_000);
  const history = new TraceHistory(chunks);

  test("is where a player gets to, whichever way it came", () => {
    const player = new TracePlayer(chunks[0]!.open!);
    for (const chunk of chunks) player.feed(chunk);
    const { end } = history;
    expect(end.counts).toEqual(player.counts);
    expect(end.only).toEqual(player.only);
    expect(end.fails).toEqual(player.fails);
    expect(end.failsAt).toEqual(player.failsAt);
    expect(end.filled).toBe(player.settled);
    for (const steps of [0, 1, 127, 128, 129, 500, history.steps]) {
      const walked = history.stateAfter(0);
      for (let s = 0; s < steps; s++) history.apply(walked, s);
      expect(walked).toEqual(history.stateAfter(steps));
    }
  });

  test("follows one entry: its words left after every step, and the steps about it", () => {
    const slot = history.stepAt(0).slot;
    const { counts, about, tried } = history.follow(slot);
    expect(about[0]).toBe(0);
    expect(tried).toBeGreaterThan(0);
    for (const steps of [0, 3, 200, history.steps])
      expect(counts[steps]).toBe(history.stateAfter(steps).counts[slot]);
  });
});
