import { describe, expect, it } from "vitest";
import { formLine } from "./definitionText";
import { buildDefinition } from "@crossy/definitions";

describe("what an entry is a form of, in words", () => {
  it("gives both readings", () => {
    const toes = buildDefinition("TOES", {
      o: {
        g: [
          ["toe", "n", "plural of", [["digit"]]],
          ["toe", "v", "-s form of", [["walk"]]],
        ],
      },
    });
    expect(formLine(toes!)).toBe("plural of toe, or form of the verb toe");
  });
  it("says nothing of a plain word", () => {
    const tarot = buildDefinition("TAROT", {
      o: { g: [["tarot", "n", "", [["cards"]]]] },
    });
    expect(formLine(tarot!)).toBeNull();
  });
});
