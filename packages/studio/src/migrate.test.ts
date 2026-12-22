// Opening a saved puzzle.
import { describe, expect, it } from "vitest";
import { DocumentUnreadable, migrate, SchemaTooNew } from "./index";
import { draw } from "./testing";

const TEN = draw({
  grid: ["TEN", "O#O", "NET"],
  answers: { TEN: { clues: [], themeEntry: true } },
});

describe("migrate", () => {
  it("INV-S9: opens a schema 1 document as it is", () => {
    const saved: unknown = JSON.parse(JSON.stringify(TEN));
    expect(migrate(saved)).toEqual(TEN);
  });

  it("INV-S9: refuses a document from a newer Crossy by name, whatever is in it", () => {
    expect(() => migrate({ schemaVersion: 2 })).toThrow(SchemaTooNew);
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
