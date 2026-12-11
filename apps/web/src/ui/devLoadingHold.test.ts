// The dev-only loading hold (`?holdLoading=<ms>`): a reviewer can stand a list's loading state
// long enough to look at it. Parsing only; the hook gates it behind import.meta.env.DEV.
import { describe, expect, it } from "vitest";
import { holdLoadingMs } from "./devLoadingHold";

describe("holdLoadingMs (the dev loading hold's query param)", () => {
  it("reads whole milliseconds", () => {
    expect(holdLoadingMs("?holdLoading=3000")).toBe(3000);
    expect(holdLoadingMs("?token=T&holdLoading=250")).toBe(250);
  });

  it("no param is no hold", () => {
    expect(holdLoadingMs("")).toBe(0);
    expect(holdLoadingMs("?token=T")).toBe(0);
  });

  it.each(["", "abc", "-5", "1.5", "1e3"])(
    "a junk value (%j) is no hold",
    (raw) => {
      expect(holdLoadingMs(`?holdLoading=${raw}`)).toBe(0);
    },
  );

  it("caps at a minute so a typo never wedges the page", () => {
    expect(holdLoadingMs("?holdLoading=99999999")).toBe(60_000);
  });
});
