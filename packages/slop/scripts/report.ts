// What a person reads after a run: the board and its clues, and a table of where the time and the money
// went. The clock has no answer in it, so it is what the command prints. The rest goes to files.
import { ran, spent } from "../src/index";
import type { Asked, Work } from "../src/index";
import { maskOf } from "../src/grids";

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
const dollars = (usd: number): string => `$${usd.toFixed(3)}`;

/** The clock, the tokens, the price and the level. No answer, clue or typed word (INV-S11). */
export function clockLines(asked: Asked, work: Work): string[] {
  const took = work.clock.map(({ step, ms }, i) => {
    // A step that ran twice is two lines, and its calls belong to the run they were made in.
    const nth = work.clock.slice(0, i).filter((c) => c.step === step).length;
    return (
      `${step.padEnd(8)}${nth > 0 ? ` again` : ""}`.padEnd(16) +
      seconds(ms).padStart(8)
    );
  });
  const by = new Map<
    string,
    { n: number; ms: number; in: number; out: number; usd: number }
  >();
  for (const c of work.calls) {
    const key = `${c.task} (${c.model})`;
    const had = by.get(key) ?? { n: 0, ms: 0, in: 0, out: 0, usd: 0 };
    by.set(key, {
      n: had.n + 1,
      ms: Math.max(had.ms, c.ms),
      in: had.in + c.tokensIn,
      out: had.out + c.tokensOut,
      usd: had.usd + c.usd,
    });
  }
  const m = work.measure;
  return [
    ...took,
    `${"in all".padEnd(16)}${seconds(ran(work)).padStart(8)}   ${dollars(spent(work))} at list price, ${work.calls.length} calls`,
    "",
    ...[...by].map(
      ([key, c]) =>
        `${key.padEnd(16)} ${String(c.n).padStart(3)} calls, slowest ${seconds(c.ms)}, ${c.in} tokens in, ${c.out} out, ${dollars(c.usd)}`,
    ),
    "",
    m === null
      ? "level: not measured"
      : `level: asked ${asked.level}. ${m.once} of ${m.clues} at once, ${m.hard} hard, ${m.joined} of them joined, ${m.fewestWaysIn} at once in the thinnest part`,
    ...(work.levelFaults === null
      ? []
      : Object.entries(work.levelFaults).map(
          ([level, faults]) =>
            `  ${level}: ${faults.length === 0 ? "yes" : faults.join(", ")}`,
        )),
    work.failure === null
      ? `ended: ${work.next}`
      : `ended: failed at ${work.failure.at}, ${work.failure.because}`,
  ];
}

const textFor = (work: Work, id: string): string =>
  work.choices.find((c) => c.key === work.picked[id])?.text ?? "";

const spaced = (rows: readonly string[]): string[] =>
  rows.map((row) =>
    [...row].map((c) => (c === "#" ? "■" : c === "." ? "·" : c)).join(" "),
  );

/** The puzzle as a solver has it: a pattern and its clues. */
export function puzzleText(work: Work): string {
  const board = work.board;
  if (board === null) return "";
  const side = (dir: "A" | "D"): string[] =>
    board.entries
      .filter((e) => e.id.endsWith(dir))
      .map(
        (e) =>
          `${e.id.slice(0, -1).padStart(3)}. ${textFor(work, e.id)} (${e.letters.length})`,
      );
  return [
    work.reading?.title ?? "",
    work.reading?.idea ?? "",
    "",
    ...spaced(maskOf(board.rows)),
    "",
    "Across",
    ...side("A"),
    "",
    "Down",
    ...side("D"),
    "",
  ].join("\n");
}

/** Everything, answers included. */
export function reportText(asked: Asked, work: Work): string {
  const board = work.board;
  const r = work.reading;
  return [
    `words: ${asked.words}`,
    `size: ${asked.size}   level: ${asked.level}`,
    `title: ${r?.title ?? ""}`,
    `idea: ${r?.idea ?? ""}`,
    ...(r?.turned == null ? [] : [`turned: ${r.turned}`]),
    ...(r === null || r.names.length === 0
      ? []
      : [`names someone: ${r.names.join(", ")}`]),
    `offered: ${r?.words.map((w) => w.written).join(", ") ?? ""}`,
    "",
    ...clockLines(asked, work),
    "",
    ...(board === null ? [] : spaced(board.rows)),
    "",
    ...(board?.entries ?? []).map((e) => {
      const choice = work.choices.find((c) => c.key === work.picked[e.id]);
      const marks = [e.theme ? "THEME" : "", e.fewKnow ? "few know" : ""]
        .filter(Boolean)
        .join(", ");
      return `${e.id.padEnd(4)} ${e.letters.padEnd(15)} ${choice?.text ?? "(none)"}   [${work.jobs[e.id] ?? ""}: ${choice?.got ?? ""}]${marks ? ` ${marks}` : ""}`;
    }),
    "",
  ].join("\n");
}
