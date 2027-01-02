import { expect, it } from "vitest";
import { LONG, warningsOf } from "./warnings";
import { changedArticle, smallHelp } from "./small.test-util";

const saying = (words: number) =>
  smallHelp(
    changedArticle(
      "rebus",
      "on a keyboard.",
      `on a keyboard. ${"word ".repeat(words)}`,
    ),
  );

it("warns of an article that is long for one of its readers, and of no other", () => {
  expect(warningsOf(smallHelp())).toEqual([]);
  expect(warningsOf(saying(LONG))).toEqual([
    expect.stringMatching(/^help\/rebus\.md has \d+ words/),
  ]);
});

it("counts what one reader is given, not the steps of every device", () => {
  const each = (LONG * 2) / 3;
  const part = (device: string) =>
    `## On ${device}\n\nplatform: ${device}\n\n${"word ".repeat(each)}\n\n`;
  const help = smallHelp(
    changedArticle(
      "rebus",
      "## In a puzzle",
      `${part("web")}${part("ios")}## In a puzzle`,
    ),
  );
  expect(warningsOf(help)).toEqual([]);
});

it("warns of a word that stands for another", () => {
  const vague = smallHelp(
    changedArticle("rebus", "on a keyboard.", "to do something."),
  );
  expect(warningsOf(vague)).toEqual([
    expect.stringMatching(/^help\/rebus\.md:12 says “something”/),
  ]);
});
