// The first search, played from recorded runs: it ends on what was found, it is over soon after the
// search is, and what it shows on the way is something the search really held.
import { describe, expect, it } from "vitest";
import type {
  BuildResult,
  BuildTraceChunk,
  FillResult,
  RunEnding,
  TraceChunk,
} from "../contracts";
import { BuildStory } from "./buildStory";
import { FirstSearch } from "./firstSearch";
import type { Stage } from "./firstSearch";
import { recordedRun } from "./recorded/runs.test-util";
import type { RunName } from "./recorded/runs.test-util";

const FRAME = 16;

/** Play a recorded run as it came, the search `slower` times slower, and look at every frame. */
function play(
  name: RunName,
  { slower = 1, ending = "filled" as RunEnding } = {},
  look: (search: FirstSearch) => void = () => {},
) {
  const run = recordedRun(name);
  const shape = { cols: run.pattern[0]!.length, rows: run.pattern.length };
  const chunks: (TraceChunk | BuildTraceChunk)[] = [];
  const build = run.themeEntries.length > 0;
  const search = new FirstSearch(shape, build ? "build" : "fill", { chunks });
  const over = run.chunks.at(-1)!.at * slower;
  const stages: Stage[] = [];
  let ms = 0;
  for (; search.stage !== "done" && ms < 60_000; ms += FRAME) {
    while (
      chunks.length < run.chunks.length &&
      run.chunks[chunks.length]!.at * slower <= ms
    )
      chunks.push(run.chunks[chunks.length]!.chunk);
    search.tick(FRAME, ms >= over ? ending : null);
    if (stages.at(-1) !== search.stage) stages.push(search.stage);
    look(search);
  }
  return { run, search, stages, held: ms - over };
}
const shown = ({ scene }: FirstSearch) =>
  [...scene.letter].map((c) => (c === 0 ? "" : String.fromCharCode(c)));

describe.each(["small", "fifteen", "twentyOne"] as const)(
  "the first search of %s, letters only",
  (name) => {
    it("ends on the fill that was found, under four seconds after the search", () => {
      const { run, search, stages, held } = play(name);
      const letters = shown(search);
      for (const [square, letter] of (run.result as FillResult).squares)
        expect(letters[square]).toBe(letter);
      expect(stages).toEqual(["following", "letters", "settling", "done"]);
      expect(held).toBeLessThan(4000);
    });
  },
);

describe.each(["buildEleven", "buildFifteen"] as const)(
  "the first search of %s, with theme entries",
  (name) => {
    it("ends on the grid that was found, under four and a half seconds after the search", () => {
      const { run, search, held } = play(name, { slower: 3 });
      const { pattern, places } = run.result as BuildResult;
      const grid = [...pattern!.join("")];
      const { scene } = search;
      grid.forEach((c, q) =>
        expect(scene.black[q]! > 0.9, `square ${q}`).toBe(c === "#"),
      );
      // Every card has landed on its own letter.
      for (const { x, y, letter, lift } of scene.tiles) {
        expect(
          grid[Math.round(y / 36) * scene.shape.cols + Math.round(x / 36)],
        ).toBe(letter);
        expect(lift).toBeLessThan(0.05);
      }
      expect(scene.tiles).toHaveLength(run.themeEntries.join("").length);
      expect(places).toHaveLength(run.themeEntries.length);
      const letters = shown(search);
      grid.forEach((c, q) => {
        if (letters[q] !== "") expect(letters[q]).toBe(c);
      });
      expect(held).toBeLessThan(4500);
    });

    it("sends the cards only to places the search had them in", () => {
      const story = new BuildStory();
      for (const { chunk } of recordedRun(name).chunks)
        story.feed(chunk as BuildTraceChunk);
      const real = new Set(
        story.arrangements.map(({ places }) =>
          places.map(({ square }) => square).join(),
        ),
      );
      const seen = new Set<string>();
      play(name, { slower: 8 }, ({ scene, stage }) => {
        if (stage === "waiting") return;
        const firsts = scene.tiles.filter(
          (t, i) => scene.tiles[i - 1]?.entry !== t.entry,
        );
        if (firsts.some((t) => t.next !== null)) return;
        seen.add(
          firsts
            .map(({ to }) => (to.y / 36) * scene.shape.cols + to.x / 36)
            .join(),
        );
      });
      expect(seen.size).toBeGreaterThan(0);
      for (const places of seen) expect(real).toContain(places);
    });

    it("draws no grid for a search that found none", () => {
      const { search, stages } = play(name, { ending: "ranOutOfTime" });
      expect(stages).not.toContain("placing");
      expect(Math.max(...search.scene.black)).toBeLessThan(0.01);
      expect(search.scene.tiles.every((t) => t.alpha < 0.05)).toBe(true);
    });
  },
);

describe("a build of a grid that had something in it", () => {
  // A row of letters with a black square after it, fixed. The build tries a pattern, starts again,
  // and is filled with another.
  const own = new Map([..."CAT"].map((c, i) => [i, c] as const));
  const chunk = {
    open: {
      size: 5,
      themeEntries: [],
      pattern: ["CAT#.", ".....", ".....", ".....", "....."],
    },
    records: Int32Array.from([
      1, 4, 2, 0, 20, 21, 5, 6, 2, -1, -1, 1, 4, 2, 0, 4, 21, 5, 8,
    ]),
  };

  it("never moves its letters or its black squares", () => {
    const chunks: BuildTraceChunk[] = [];
    const search = new FirstSearch(
      { cols: 5, rows: 5 },
      "build",
      { chunks },
      own,
    );
    for (let ms = 0; ms < 8000 && search.stage !== "done"; ms += FRAME) {
      if (ms > 100 && chunks.length === 0) chunks.push(chunk);
      search.tick(FRAME, ms > 2500 ? "filled" : null);
      const { scene } = search;
      expect(scene.own).toBe(own);
      expect(scene.tiles).toHaveLength(0);
      if (chunks.length === 0) continue;
      expect(scene.black[3]).toBeCloseTo(1);
      expect(scene.drop[3]).toBe(0);
    }
    expect(search.stage).toBe("done");
    expect(
      [...search.scene.black].flatMap((b, q) => (b > 0.5 ? [q] : [])),
    ).toEqual([3, 4, 21]);
  });
});
