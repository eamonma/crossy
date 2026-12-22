import { describe, expect, it } from "vitest";
import { plain } from "./written";

describe("what a maker writes, spelled in ASCII (INV-1)", () => {
  it("takes the accents off and keeps the letters, spaces and capitals", () => {
    expect(plain("Café au lait")).toBe("Cafe au lait");
    expect(plain("PIÑATA")).toBe("PINATA");
    expect(plain("café")).toBe("cafe");
    expect(plain("ice cream")).toBe("ice cream");
  });
  it("spells out the letters that have no accent to take off", () => {
    expect(plain("smørrebrød")).toBe("smorrebrod");
    expect(plain("Œuvre")).toBe("OEuvre");
    expect(plain("straße")).toBe("strasse");
    expect(plain("Łódź")).toBe("Lodz");
  });
});
