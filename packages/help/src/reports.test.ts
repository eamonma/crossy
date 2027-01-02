import { describe, expect, it } from "vitest";
import type { Help } from "./help";
import {
  cannotStamp,
  editReport,
  plannedReport,
  readingReport,
  stampsWith,
} from "./reports";
import { SOLVE, catalogOf, changedArticle, smallHelp } from "./small.test-util";

const read = smallHelp();
/** The small help after the Rebus key was called Letters, and nobody has read the article again. */
const renamed: Help = {
  ...smallHelp({
    catalog: catalogOf(SOLVE.replace("text: Rebus", "text: Letters")),
  }),
  stamps: read.stamps,
};
const rebus = (help: Help) =>
  help.articles.find((one) => one.slug === "rebus")!;

describe("pnpm help:read", () => {
  it("shows each sentence that quotes what has changed, with the old words and with the new", () => {
    expect(readingReport(rebus(renamed), renamed))
      .toBe(`Changed since help/rebus.md was read: 1.

copy solve.rebus
  was  Rebus
  now  Letters
  help/rebus.md:1
    was  Press [Rebus], then type.
    now  Press [Letters], then type.

Read the article against this, put right what is no longer so, and try its steps. Then pnpm help:stamp rebus.`);
  });

  it("shows a shortcut's old keys and its new", () => {
    const moved = { ...read, shortcuts: { rebus: "F2" } };
    expect(readingReport(rebus(moved), moved)).toContain(
      "    was  Press [Escape | Insert] on a keyboard.\n    now  Press [F2] on a keyboard.",
    );
  });

  it("shows the old words of the device that the sentence speaks of, its arguments filled in", () => {
    const withOverride = (words: string) =>
      smallHelp({
        ...changedArticle(
          "rebus",
          "## In a puzzle",
          "## On an iPhone\n\nplatform: ios\n\nTap {solve.fill count=3}.\n\n## In a puzzle",
        ),
        catalog: catalogOf(
          `${SOLVE}  solve.fill:
    text: "{count, plural, one {Fill # square} other {Fill # squares}}"
    args: { count: number }
    note: A button.
    overrides:
      ios:
        text: "{count, plural, one {${words} #} other {${words} #}}"
        why: Shorter.
`,
        ),
      });
    const now = {
      ...withOverride("Put in"),
      stamps: withOverride("Fill").stamps,
    };
    const report = readingReport(rebus(now), now);
    expect(report).toContain("was  Tap [Fill 3].");
    expect(report).toContain("now  Tap [Put in 3].");
  });

  it("says that a name has gone, and where it stood", () => {
    const gone = {
      ...smallHelp({ catalog: catalogOf(SOLVE.replaceAll("rebus", "reb")) }),
      stamps: read.stamps,
    };
    const report = readingReport(rebus(gone), gone);
    expect(report).toContain("  now  (gone)");
    expect(report).toContain("was  Press [Rebus], then type.");
    expect(report).toContain("now  Press [solve.rebus: gone], then type.");
  });

  it("shows an article nobody has read what it rests on, and nothing as it was", () => {
    const report = readingReport(rebus(read), { ...read, stamps: {} });
    expect(report).toContain("now  Press [Rebus], then type.");
    expect(report).not.toContain("was  ");
  });

  it("says where to see how a vector file has changed, since a stamp cannot", () => {
    const vectors = new Map([
      ...read.vectors,
      ["v1/comparator/digits.json", "c3"],
    ]);
    expect(readingReport(rebus(read), { ...read, vectors })).toContain(
      "git log -p -- vectors/v1/comparator/digits.json",
    );
  });

  it("says when nothing has changed", () => {
    expect(readingReport(rebus(read), read)).toContain("Nothing has changed");
  });
});

describe("pnpm help:stamp", () => {
  it("stamps nothing that is not there: the article is put right first", () => {
    const gone = smallHelp(changedArticle("rebus", "solve.rebus", "solve.reb"));
    expect(cannotStamp(rebus(gone), gone)).toMatch(/solve\.reb/);
    expect(cannotStamp(rebus(renamed), renamed)).toBeNull();
  });

  it("stamps that article, and no other", () => {
    const stamps = JSON.parse(
      stampsWith(rebus(renamed), renamed),
    ) as Help["stamps"];
    expect(stamps["rebus"]!["copy solve.rebus"]).toBe("Letters");
    expect(stamps["first"]).toEqual(read.stamps["first"]);
  });

  it("drops the stamp of an article that has gone", () => {
    const old = { ...read, stamps: { ...read.stamps, old: {} } };
    expect(JSON.parse(stampsWith(rebus(old), old))).not.toHaveProperty("old");
  });
});

it("pnpm help:planned lists what is to be written, and for which surfaces", () => {
  expect(plannedReport(read)).toBe("pencil  Write a guess in pencil (solve)");
});

describe("after an edit to a copy file", () => {
  it("names each article that quotes or watches it, and what has changed in it", () => {
    expect(editReport("solve", renamed)).toBe(
      "copy/solve.yaml is quoted or watched by help/rebus.md. Changed since it was read: copy solve.rebus. Read the article again: pnpm help:read rebus shows it beside the sentences. Change what is no longer so, then pnpm help:stamp rebus.",
    );
  });

  it("says so when nothing that is quoted has changed", () => {
    expect(editReport("solve", read)).toBe(
      "copy/solve.yaml is quoted or watched by help/rebus.md. Nothing that it quotes has changed.",
    );
  });

  it("asks for a line of coverage for a new surface", () => {
    const coverage = Object.fromEntries(
      Object.entries(read.coverage).filter(([surface]) => surface !== "solve"),
    );
    expect(editReport("solve", { ...read, coverage })).toContain(
      "help/coverage.yaml has no line for solve",
    );
  });

  it("is silent about a surface that no article quotes", () => {
    expect(editReport("pill", read)).toBeNull();
  });
});
