// `pnpm slop:stage "words" --from <folder> --out <folder>`: an ending for a finished puzzle, start to finish, with
// its stills. What it prints has no answer, clue or typed word in it. The files do.
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Show } from "@crossy/protocol/stage";
import {
  lengthOf,
  openStage,
  readShow,
  sceneSvg,
  stillOf,
} from "@crossy/stage";
import { NEW_ENDING, runEndingStep, sheetSvg, subjectOf } from "../src/index";
import type { Work } from "../src/index";
import { pngOf, stills } from "../src/node/index";
import { claudePrint } from "./claudePrint";
import { readStageOptions, STAGE_USAGE, Unusable } from "./options";

const repository = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../..",
);

async function main(): Promise<number> {
  const { words, kept, from, out, model, limits } = readStageOptions(
    process.argv.slice(2),
    process.env,
    { cwd: process.env.INIT_CWD ?? process.cwd(), repository },
  );
  const made = JSON.parse(readFileSync(from, "utf8")) as Work;
  const subject = subjectOf({ words, kept }, made);
  if (subject === null) throw new Unusable("--from has no finished board.");
  mkdirSync(out, { recursive: true });
  const file = (name: string): string => join(out, name);
  writeFileSync(file("calls.jsonl"), "");
  const picture = async (
    name: string,
    show: Show,
    light: "day" | "night" = "day",
  ): Promise<void> =>
    writeFileSync(file(name), await pngOf(sheetSvg(show, subject.rows, light)));

  let work = NEW_ENDING;
  while (work.next !== "done") {
    work = await runEndingStep(subject, work, {
      model: claudePrint({ main: model, small: model }, (call, reply) =>
        appendFileSync(
          file("calls.jsonl"),
          `${JSON.stringify({ call: { ...call, pictures: call.pictures?.length }, reply })}\n`,
        ),
      ),
      stills,
      clock: () => performance.now(),
      limits,
    });
    const { step, ms } = work.clock.at(-1)!;
    const calls = work.calls.filter((call) => call.step === step);
    const sum = (of: "usd" | "tokensIn" | "tokensOut"): number =>
      calls.reduce((total, call) => total + call[of], 0);
    console.log(
      `${step.padEnd(6)} ${(ms / 1000).toFixed(1).padStart(6)} s   $${sum("usd").toFixed(3)}   ${calls.length} calls, ${sum("tokensIn")} tokens in, ${sum("tokensOut")} out${work.missed === null ? "" : `   ${work.missed}`}`,
    );
    writeFileSync(file("ending.json"), JSON.stringify(work, null, 2));
  }

  const first = readShow(work.staged);
  if (first !== null) await picture("first.png", first);
  const { show } = work;
  if (show === null) {
    console.log("no ending");
    return 1;
  }
  writeFileSync(
    file("show.json"),
    JSON.stringify({ puzzle: subject, idea: work.ideas[0], show }, null, 2),
  );
  await picture("show.png", show);
  await picture("show-night.png", show, "night");
  const still = openStage(show, subject.rows).at(stillOf(show));
  writeFileSync(
    file("still.png"),
    await pngOf(
      sceneSvg(still, subject.rows).replace(
        "<svg ",
        `<svg width="900" height="${Math.round((900 * subject.rows.length) / subject.rows[0]!.length)}" `,
      ),
    ),
  );
  console.log(
    `a show of ${(lengthOf(show) / 1000).toFixed(1)} s, ${show.events.length} events, ${show.props.length} props, ${JSON.stringify(show).length} bytes\n${out}`,
  );
  return 0;
}

main().then(
  (code) => (process.exitCode = code),
  (error: unknown) => {
    const unknown =
      error instanceof TypeError &&
      String((error as { code?: string }).code).startsWith("ERR_PARSE_ARGS");
    if (!(error instanceof Unusable) && !unknown) throw error;
    console.error(`${(error as Error).message}\n\n${STAGE_USAGE}`);
    process.exitCode = 2;
  },
);
