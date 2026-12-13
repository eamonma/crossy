// Lists of names join with the catalog's list keys (docs/design/copy-catalog.md §8): two names
// take common.list.two; three or more fold all but the last with common.list.series, then
// common.list.last. A spoken run of parts (joinSeries) folds them all with common.list.series.
// A locale-aware list formatter is a later decision.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { joinList, joinSeries } from "./listJoin";

const { two, series, last } = Copy.common.list;

describe("joinSeries", () => {
  it("reads nothing for no parts, and one part as itself", () => {
    expect(joinSeries([])).toBe("");
    expect(joinSeries(["54 Across"])).toBe("54 Across");
  });

  it("folds every part right to left with common.list.series, with no last word", () => {
    expect(joinSeries(["54 Across", "50 Down", "49 Across"])).toBe(
      series({
        first: "54 Across",
        rest: series({ first: "50 Down", rest: "49 Across" }),
      }),
    );
  });
});

describe("joinList", () => {
  it("reads nothing for no names", () => {
    expect(joinList([])).toBe("");
  });

  it("reads one name as itself", () => {
    expect(joinList(["Ana"])).toBe("Ana");
  });

  it("joins two with common.list.two", () => {
    expect(joinList(["Ana", "Ben"])).toBe(two({ first: "Ana", second: "Ben" }));
  });

  it("joins three with common.list.series, then common.list.last", () => {
    expect(joinList(["Ana", "Ben", "Cleo"])).toBe(
      last({ rest: series({ first: "Ana", rest: "Ben" }), last: "Cleo" }),
    );
  });

  it("folds many right to left before the last", () => {
    expect(joinList(["Ana", "Ben", "Cleo", "Dev", "Eve"])).toBe(
      last({
        rest: series({
          first: "Ana",
          rest: series({
            first: "Ben",
            rest: series({ first: "Cleo", rest: "Dev" }),
          }),
        }),
        last: "Eve",
      }),
    );
  });

  it("keeps each name as given, commas and all", () => {
    expect(joinList(["Ana, Jr.", "Ben"])).toBe(
      two({ first: "Ana, Jr.", second: "Ben" }),
    );
  });
});
