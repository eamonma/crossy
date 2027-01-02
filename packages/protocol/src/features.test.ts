// The closed list of feature names `GET /me` may carry (PROTOCOL.md section 12, "Features").
import { describe, expect, it } from "vitest";
import { FEATURES, readFeatures } from "./features";

describe("features (PROTOCOL.md section 12)", () => {
  it("names each feature once", () => {
    expect(new Set(FEATURES).size).toBe(FEATURES.length);
  });

  it("reads the names it knows", () => {
    expect(readFeatures(["studio"])).toEqual(["studio"]);
    expect(readFeatures(["crews", "studio"])).toEqual(["studio", "crews"]);
    expect(readFeatures(["slopmaking", "slop"])).toEqual([
      "slop",
      "slopmaking",
    ]);
    expect(readFeatures(["suggest-looks", "studio"])).toEqual([
      "studio",
      "suggest-looks",
    ]);
    expect(readFeatures([])).toEqual([]);
  });

  it("drops a name it does not know, as a newer server may send one (section 14)", () => {
    expect(readFeatures(["tomorrow", "studio"])).toEqual(["studio"]);
    // Names compare exactly: no case folding (INV-1).
    expect(readFeatures(["Studio"])).toEqual([]);
  });

  it("reads an absent or malformed field as none, as an older server omits it (section 14)", () => {
    for (const value of [undefined, null, "studio", { studio: true }, [1]]) {
      expect(readFeatures(value)).toEqual([]);
    }
  });
});
