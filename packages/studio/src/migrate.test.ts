// Opening a saved puzzle.
import { describe, expect, it } from "vitest";
import {
  createDocument,
  DocumentUnreadable,
  migrate,
  SchemaTooNew,
} from "./index";
import { draw } from "./testing";

const TEN = draw({
  grid: ["TEN", "O#O", "NET"],
  answers: { TEN: { clues: [], themeEntry: true } },
});

describe("migrate", () => {
  it("INV-S9: opens a document of schema 1 or 2 as it is, and leaves it at the schema it has", () => {
    const gray = draw({ grid: ["A#B"], squares: { "1": { suggested: true } } });
    for (const document of [{ ...TEN, schemaVersion: 1 }, TEN, gray]) {
      const saved: unknown = JSON.parse(JSON.stringify(document));
      expect(migrate(saved)).toEqual(document);
    }
  });

  it("INV-S9: makes a puzzle that every Crossy still open can read", () => {
    const made = createDocument({ rows: 3, cols: 3, preset: "mini" });
    expect(made.schemaVersion).toBe(1);
  });

  it("INV-S9: refuses a document from a newer Crossy by name, whatever is in it", () => {
    expect(() => migrate({ schemaVersion: 3 })).toThrow(SchemaTooNew);
  });

  it("refuses a file that is not a sound puzzle, and says where it breaks", () => {
    for (const file of [null, "x", {}, { ...TEN, schemaVersion: 0 }])
      expect(() => migrate(file)).toThrow(DocumentUnreadable);
    try {
      migrate({ ...TEN, grid: { ...TEN.grid, rows: 4 } });
      expect.unreachable();
    } catch (error) {
      expect((error as DocumentUnreadable).violations).toEqual([
        { rule: "D1", at: "grid" },
      ]);
    }
  });
});
