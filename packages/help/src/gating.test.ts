// Nobody is told of a feature they do not have, by anything the site gives them: the repo's own help, drawn
// for somebody with no feature, with each one alone, and with all.
import { describe, expect, it } from "vitest";
import { EVERYBODY, leaksIn } from "./leaks.test-util";
import { loadHelp } from "./load";
import { drawnFor } from "./site";
import { changedArticle, smallHelp } from "./small.test-util";

const { help } = loadHelp();
const EACH = EVERYBODY.map(
  (features) => [features.join(" and ") || "no feature", { features }] as const,
);

describe.each(EACH)("the help for somebody with %s", (_name, { features }) => {
  const site = drawnFor(help, features);

  it("says nothing of a feature they do not have", () => {
    expect(leaksIn(site, help, features)).toEqual([]);
  });

  it("has a crossword, a list and pages of the same articles, and no more", () => {
    const pages = Object.keys(site.articles).sort();
    expect(site.crossword.entries.map((one) => one.slug).sort()).toEqual(pages);
    expect(
      site.groups
        .flatMap((group) => group.articles.map((one) => one.slug))
        .sort(),
    ).toEqual(pages);
  });

  it("numbers the crossword from 1 with none left out, so no number is missed", () => {
    const numbers = new Set(site.crossword.entries.map((one) => one.number));
    expect([...numbers].sort((a, b) => a - b)).toEqual(
      Array.from(numbers, (_, i) => i + 1),
    );
  });

  it("links only to pages they have", () => {
    const links = [...JSON.stringify(site).matchAll(/"to":"([^"]+)"/g)];
    for (const [, to] of links) expect(site.articles).toHaveProperty(to!);
  });
});

describe("the walk itself", () => {
  const small = smallHelp();

  it("finds an article that is given to somebody without its feature", () => {
    const leaks = leaksIn(drawnFor(small, ["studio"]), small, []);
    expect(leaks).toEqual(
      expect.arrayContaining([
        "first",
        "Make your first puzzle",
        "In a puzzle you make",
        "The Studio",
        "Start with a word",
        "FIRST",
        "the word for studio",
      ]),
    );
  });

  it("finds a feature's own word in a sentence for everybody", () => {
    const leaky = smallHelp(
      changedArticle("rebus", "on a keyboard", "in the Studio"),
    );
    expect(leaksIn(drawnFor(leaky, []), leaky, [])).toContain(
      "the word for studio",
    );
  });
});
