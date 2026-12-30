// The scenarios of vectors/studio/desk, on the programs as they are written, then on the one file an
// app loads, in a JavaScript engine that has the language and nothing else.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { beforeAll, describe, expect, it } from "vitest";
import { draw, drawing, expectMatch } from "@crossy/studio/testing";
import type { Drawn } from "@crossy/studio/testing";
import type { StudioDocument } from "@crossy/protocol/studio";
import { bundle } from "../scripts/bundle";
import { createDeskProgram } from "./host/desk";
import { createFillerProgram } from "./host/fillerProgram";
import { playScenario } from "./testing";
import type { Programs, Scenario } from "./testing";

const folder = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../vectors/studio/desk",
);
const DRAWN = ["grid", "squares", "rules", "answers", "meta", "autofill"];
type Drawing = Scenario & { readonly given: Drawn };
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".json"))
  .map((name) => ({
    name,
    scenarios: JSON.parse(
      readFileSync(resolve(folder, name), "utf8"),
    ) as Drawing[],
  }));

function play(scenario: Drawing, programs: Programs): Promise<void> {
  const { given, ...rest } = scenario;
  const options = Object.fromEntries(
    Object.entries(given).filter(([key]) => !DRAWN.includes(key)),
  );
  return playScenario(
    { ...rest, given: options },
    draw(given),
    programs,
    ({ document, ...read }, { grid, ...then }, at) => {
      if (grid !== undefined)
        expect(drawing(document as StudioDocument), `step ${at}`).toEqual(grid);
      expectMatch(read, then, `step ${at}`);
    },
  );
}

/** An engine with JavaScript and nothing of a page or of node: not even a console. */
function plainEngine(script: string): Programs {
  const context = createContext(Object.create(null) as object);
  runInContext("delete globalThis.console", context);
  return runInContext(
    `(() => { ${script}; return Studio; })()`,
    context,
  ) as Programs;
}

describe.each(files)("$name", ({ scenarios }) => {
  let bundled: Programs;
  beforeAll(async () => {
    bundled = plainEngine(await bundle());
  });
  it.each(scenarios)("$name", (scenario) =>
    play(scenario, { desk: createDeskProgram, filler: createFillerProgram }),
  );
  it.each(scenarios)("in the file an app loads: $name", (scenario) =>
    play(scenario, bundled),
  );
});
