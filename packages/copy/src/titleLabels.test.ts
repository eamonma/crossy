// The solver titles' labels live in two places on purpose (docs/design/copy-catalog.md §8,
// "Titles and the vector"): vectors/analysis/title-labels.json is the authority every platform
// is pinned to (vectors outrank the catalog), and copy/titles.yaml carries the same labels so
// each platform reads them through its accessors and a translator gets them with notes. This
// test is what keeps them one source: a label edited in either place without the other fails CI.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadCatalog } from "./catalog";
import { REPO_ROOT } from "./generate";

interface VectorLabel {
  readonly key: string;
  readonly label: string;
}

const vector = JSON.parse(
  readFileSync(join(REPO_ROOT, "vectors/analysis/title-labels.json"), "utf8"),
) as { labels: readonly VectorLabel[] };

/** The wire's kebab title key as a catalog key segment: one-hit-wonder -> oneHitWonder. */
function segment(key: string): string {
  return key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

const { catalog } = loadCatalog(REPO_ROOT);
const titles = catalog.surfaces.find((s) => s.name === "titles");
const labels = new Map(
  (titles?.messages ?? [])
    .filter((m) => m.key.endsWith(".label"))
    .map((m) => [m.key, m]),
);

describe("title labels: the catalog equals vectors/analysis/title-labels.json", () => {
  it("has the titles surface", () => {
    expect(titles).toBeDefined();
  });

  it.each(vector.labels)("$key reads the vector's label", ({ key, label }) => {
    const message = labels.get(`titles.${segment(key)}.label`);
    expect(message?.text).toBe(label);
    // One text on every platform: an override would fork the label the vector freezes.
    expect(message?.overrides).toEqual({});
    expect(message?.args).toEqual([]);
  });

  it("has a label for exactly the vector's keys, no more", () => {
    expect([...labels.keys()].sort()).toEqual(
      vector.labels.map((l) => `titles.${segment(l.key)}.label`).sort(),
    );
  });

  it("ships every label to every platform that renders titles, the server card included", () => {
    for (const message of labels.values())
      expect([...message.platforms].sort()).toEqual(
        ["android", "ios", "server", "web"].sort(),
      );
  });
});
