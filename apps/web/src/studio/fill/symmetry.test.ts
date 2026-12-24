// The filler knows no document types, so it works out a black square's partners for itself. The grid
// it builds is put in with the puzzle's own rule, and the two must be one rule.
import { BuildJob, withPartners } from "@crossy/fill";
import type { BuildResult } from "@crossy/fill";
import { partnersOf, warnings } from "@crossy/studio";
import { expect, test } from "vitest";
import { builtGrid, placeGrid } from "../autofill/placing";
import { buildRequest } from "../autofill/request";
import { drawing, drawn, fakeStudio } from "../contracts/fakes";
import { SYMMETRIES } from "../home/newPuzzle";
import { shippedLexicon } from "./shipped.test-util";

test.each(SYMMETRIES)(
  "a black square has the same partners in the filler and in the puzzle: %s",
  (symmetry) => {
    for (const [rows, cols] of [
      [5, 5],
      [6, 6],
      [15, 15],
      [4, 7],
      [15, 16],
    ] as const)
      for (let square = 0; square < rows * cols; square++) {
        const [own, ...partners] = withPartners(square, rows, cols, symmetry);
        expect(own).toBe(square);
        expect(partners.sort((a, b) => a - b)).toEqual(
          partnersOf({ rows, cols }, symmetry, square),
        );
      }
  },
);

test.each(SYMMETRIES)(
  "a grid built with a theme goes in the puzzle as it was built: %s",
  (symmetry) => {
    const rows = ["##.......", ...Array<string>(8).fill(".........")];
    const studio = fakeStudio(
      drawn(rows, { symmetry, themeEntries: ["Bristol", "gnocchi"] }),
    );
    const asked = buildRequest(studio.read().document);
    const job = new BuildJob(
      shippedLexicon(),
      { ...asked, requestId: "b", budgetMs: 30_000, seed: 1 },
      () => performance.now(),
    );
    let result: BuildResult | null = null;
    while (!job.done)
      for (const said of job.step(50))
        if (said.type === "result") result = said;
    expect(result!.ending).toBe("filled");
    const run = {
      at: "2026-01-01T00:00:00.000Z",
      engine: "test",
      seed: 1,
      wordLists: [],
      minScore: 50,
      ownWords: 0,
    };
    const grid = builtGrid(result!, asked.themeEntries)!;
    for (const command of placeGrid(studio.read(), grid, run))
      studio.run(command);
    const { document } = studio.read();
    expect(drawing(document)).toEqual(result!.pattern);
    expect(warnings(document).map(({ code }) => code)).not.toContain(
      "NOT_SYMMETRIC",
    );
  },
);
