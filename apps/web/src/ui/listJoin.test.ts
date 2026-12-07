// Lists of names join with the catalog's list keys (docs/design/copy-catalog.md §8): two names
// take common.list.two; three or more fold all but the last with common.list.series, then
// common.list.last. A locale-aware list formatter is a later decision.
import { Copy } from "@crossy/copy/web";
import { describe, expect, it } from "vitest";
import { joinList } from "./listJoin";

const { two, series, last } = Copy.common.list;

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
