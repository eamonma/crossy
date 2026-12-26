import { describe, expect, it } from "vitest";
import { askedWords } from "@crossy/protocol";
import { Copy } from "@crossy/copy/web";
import { faultsIn } from "../looks/looks.test-util";
import { dealOf } from "../looks/pick";
import { isVague } from "../say";
import { exampleOf, EXAMPLES } from "./examples";

describe("the example in the empty field", () => {
  it("could be sent as it stands", () => {
    expect(EXAMPLES).toContain(Copy.slop.ask.example);
    expect(EXAMPLES).toHaveLength(11);
    expect(new Set(EXAMPLES).size).toBe(11);
    for (const words of EXAMPLES) {
      expect(askedWords(words)).toEqual({ words });
      expect(isVague(words)).toBe(false);
      expect(words).toBe(words.toLowerCase());
      expect(faultsIn(words)).toEqual([]);
    }
  });

  it("is one to a visit, and every one of them comes", () => {
    const seen = Array.from({ length: 200 }, (_, i) =>
      exampleOf(dealOf(`visit ${i}`)),
    );
    expect(new Set(seen)).toEqual(new Set(EXAMPLES));
    expect(exampleOf(7)).toBe(exampleOf(7));
  });
});
