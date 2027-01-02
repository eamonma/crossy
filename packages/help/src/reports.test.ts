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
  it("shows what has changed, as it was and as it is, beside the sentences that quote it", () => {
    const report = readingReport(rebus(renamed), renamed);
    expect(report).toContain("copy solve.rebus");
    expect(report).toContain("was  Rebus");
    expect(report).toContain("now  Letters");
    expect(report).toContain("help/rebus.md:1  Press [Letters], then type.");
    expect(report).not.toContain("shortcut rebus");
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
      "copy/solve.yaml is quoted or watched by help/rebus.md. Changed since it was read: copy solve.rebus. Read the article again with pnpm help:read rebus, and change its steps if they are no longer so.",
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
