import { describe, expect, it } from "vitest";
import { createPrintedLines, linesFor } from "./printedLines";

describe("lines in print", () => {
  const ten = (text: string): number => text.length * 10;
  it("breaks between words, never inside one", () => {
    expect(linesFor("aaaa bbbb", ten, 100)).toBe(1);
    expect(linesFor("aaaaa bbbbb", ten, 100)).toBe(2);
    expect(linesFor("aaaaaaaaaaaaaaa", ten, 100)).toBe(1);
  });
  it("estimates without a canvas", () => {
    const lines = createPrintedLines();
    expect(lines("Lead in the cast")).toBe(1);
    expect(lines("Lead in the cast ".repeat(8))).toBeGreaterThan(3);
  });
});
