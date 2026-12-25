// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { faultsIn } from "../looks/looks.test-util";
import { dealOf } from "../looks/pick";
import { visitId } from "../visit";
import { ABOUT, PROMISES, promiseOf } from "./promises";

describe("what the poster promises", () => {
  it("keeps the rules every joke keeps, and no two are the same", () => {
    expect([...PROMISES, ABOUT].flatMap(faultsIn)).toEqual([]);
    expect(new Set(PROMISES).size).toBe(PROMISES.length);
  });

  it("is the same for a visit, over a reload too, and changes from visit to visit", () => {
    sessionStorage.clear();
    const id = visitId();
    expect(id).toMatch(/^[0-9a-f]{24}$/);
    expect(visitId()).toBe(id);
    expect(sessionStorage.getItem("crossy-slop-visit")).toBe(id);
    const seen = new Set(
      Array.from({ length: 60 }, (_, i) =>
        promiseOf(dealOf(`visit ${i}`)).join(" "),
      ),
    );
    expect(seen.size).toBe(PROMISES.length);
  });
});
