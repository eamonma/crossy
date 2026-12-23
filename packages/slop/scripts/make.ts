// `pnpm slop:make "words" --size 9 --level easy --out <folder>`: one whole puzzle, start to finish, with
// the clock of each step. What it prints has no answer, clue or typed word in it. The files do.
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NEW_WORK, runStep, STEPS } from "../src/index";
import type { Work } from "../src/index";
import { openBuilder, readWordStore } from "../src/node/index";
import { claudePrint } from "./claudePrint";
import { readOptions, Unusable, USAGE } from "./options";
import { clockLines, puzzleText, reportText } from "./report";

const repository = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../..",
);

async function main(): Promise<number> {
  const options = readOptions(process.argv.slice(2), process.env, {
    // pnpm runs this in the package's folder, and says where it was typed.
    cwd: process.env.INIT_CWD ?? process.cwd(),
    repository,
  });
  const { asked, out, models, seed, writers, until, limits } = options;
  mkdirSync(out, { recursive: true });
  const file = (name: string): string => join(out, name);
  writeFileSync(file("calls.jsonl"), "");

  const words = await readWordStore();
  const builder = openBuilder(words.packed);
  const clock = (): number => performance.now();
  let work: Work =
    options.from === null
      ? NEW_WORK
      : (JSON.parse(readFileSync(options.from, "utf8")) as Work);
  try {
    const last = STEPS.indexOf(until);
    for (;;) {
      const next = STEPS.findIndex((step) => step === work.next);
      if (next < 0 || next > last) break;
      work = await runStep(asked, work, {
        model: claudePrint(models, (call, reply) =>
          appendFileSync(
            file("calls.jsonl"),
            `${JSON.stringify({ call, reply })}\n`,
          ),
        ),
        grids: builder,
        words,
        clock,
        now: () => new Date().toISOString(),
        seed,
        limits,
        writers,
      });
      const { step, ms } = work.clock.at(-1)!;
      console.log(`${step} ${(ms / 1000).toFixed(1)} s`);
      writeFileSync(file("work.json"), JSON.stringify(work));
    }
  } finally {
    await builder.close();
  }

  writeFileSync(file("report.txt"), reportText(asked, work));
  writeFileSync(file("puzzle.txt"), puzzleText(work));
  if (work.document !== null)
    writeFileSync(
      file("document.json"),
      `${JSON.stringify(work.document, null, 2)}\n`,
    );
  console.log(["", ...clockLines(asked, work), "", out].join("\n"));
  return work.next === "failed" ? 1 : 0;
}

main().then(
  (code) => (process.exitCode = code),
  (error: unknown) => {
    // An option nobody knows is as much the typist's to fix as a missing one.
    const unknown =
      error instanceof TypeError &&
      String((error as { code?: string }).code).startsWith("ERR_PARSE_ARGS");
    if (!(error instanceof Unusable) && !unknown) throw error;
    console.error(`${(error as Error).message}\n\n${USAGE}`);
    process.exitCode = 2;
  },
);
