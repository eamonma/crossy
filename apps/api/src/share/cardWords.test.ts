// The server card's words come from the catalog (docs/design/copy-catalog.md §8). The card's
// input type makes every word a required field, so a word the builder gains cannot be forgotten
// here without failing typecheck; these tests prove what fills each field is the server table's
// own accessor, that a card built end to end paints those words, and that the API's card modules
// hold no English of their own.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Copy } from "@crossy/copy/server";
import { completionCardSvg } from "@crossy/share-card";
import type { OgCardData } from "@crossy/share-card";
import { CARD_WORDS } from "./cardWords";

const here = dirname(fileURLToPath(import.meta.url));

/** Every text run in the SVG (text and tspan content), XML-unescaped. */
function textRuns(svg: string): string[] {
  const runs: string[] = [];
  for (const m of svg.matchAll(/<(?:text|tspan)[^>]*>([^<]*)/g)) {
    const t = m[1]!.trim();
    if (t !== "") runs.push(t.replace(/&apos;/g, "'").replace(/&amp;/g, "&"));
  }
  return runs;
}

describe("the server card's words are the server table's (copy-catalog.md §8)", () => {
  it("fills every word from @crossy/copy/server, the accessor itself, not a copy of its English", () => {
    expect(CARD_WORDS).toEqual({
      time: Copy.share.card.time,
      solvers: Copy.analysis.stats.solvers,
      squares: Copy.analysis.stats.squares,
      sittings: Copy.share.card.sittings,
      sittingCount: Copy.analysis.stats.sittings,
      firstSquare: Copy.share.card.firstSquare,
      lastSquare: Copy.share.card.lastSquare,
      solvedBy: Copy.share.card.solvedBy,
      byline: Copy.share.card.byline,
      size: Copy.share.card.size,
      solverCount: Copy.share.card.solvers,
      squareCount: Copy.share.card.squares,
    });
  });

  it("a card built end to end paints the catalog's words on every variant the server draws", () => {
    const card: OgCardData = {
      rows: 2,
      cols: 2,
      blocks: [],
      ownersByCell: { 0: 0, 1: 0, 2: 1, 3: 1 },
      fillOrderByCell: { 0: 0, 1: 1 / 3, 2: 2 / 3, 3: 1 },
      solvers: [
        {
          name: "Ada",
          colorLight: "#8B68E8",
          colorDark: "#C0A8FF",
          title: { label: Copy.personality.workhorse.name },
        },
        { name: "Grace", colorLight: "#F56C2A", colorDark: "#FF7C00" },
      ],
      stats: {
        activeSeconds: 20,
        sittingCount: 2,
        solverCount: 2,
        squareCount: 4,
      },
      puzzle: { title: "Mini", author: "O'Neill" },
      solvedOn: "Jul 17, 2026",
      words: CARD_WORDS,
    };
    const byline = Copy.share.card.byline({
      author: "O'Neill",
      cols: 2,
      rows: 2,
    });

    const og = textRuns(
      completionCardSvg(card, { ground: "light", variant: "og" }).svg,
    );
    expect(og).toContain(byline);
    expect(og).toContain(Copy.share.card.solvers({ count: 2 }));
    expect(og).toContain(Copy.analysis.stats.sittings({ count: 2 }));
    expect(og).toContain(Copy.personality.workhorse.name);

    const portrait = textRuns(
      completionCardSvg(card, { ground: "dark", variant: "portrait" }).svg,
    );
    for (const label of [
      Copy.share.card.time,
      Copy.analysis.stats.solvers,
      Copy.analysis.stats.squares,
      Copy.share.card.solvedBy,
    ]) {
      expect(portrait).toContain(label.toUpperCase());
    }
    expect(portrait).toContain(Copy.analysis.stats.sittings({ count: 2 }));

    const solo = textRuns(
      completionCardSvg(card, { ground: "light", variant: "solo" }).svg,
    );
    for (const label of [
      Copy.share.card.sittings,
      Copy.share.card.firstSquare,
      Copy.share.card.lastSquare,
    ]) {
      expect(solo).toContain(label.toUpperCase());
    }

    const once = textRuns(
      completionCardSvg(
        { ...card, stats: { ...card.stats, sittingCount: 1 } },
        { ground: "light", variant: "og" },
      ).svg,
    );
    expect(once).toContain(Copy.share.card.squares({ count: 4 }));
  });

  it("the API's card modules hold no English: cardWords.ts, personalityNames.ts and titleLabels.ts word nothing themselves", () => {
    for (const file of [
      "cardWords.ts",
      "personalityNames.ts",
      "titleLabels.ts",
    ]) {
      const source = readFileSync(resolve(here, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "")
        .replace(/^import .*$/gm, "");
      const literals = [...source.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)]
        .map((m) => m[1] ?? m[2] ?? m[3] ?? "")
        // A wire key ("one-hit-wonder") is code; wording has a space or a capital.
        .filter((s) => /[A-Za-z]+\s+[A-Za-z]|[A-Z][a-z]/.test(s));
      expect(literals, file).toEqual([]);
    }
  });
});
