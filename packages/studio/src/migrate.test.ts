// Opening a saved puzzle.
import { describe, expect, it } from "vitest";
import { DocumentUnreadable, migrate, SchemaTooNew } from "./index";
import { draw, readVectors } from "./testing";

const TEN = draw({
  grid: ["TEN", "O#O", "NET"],
  answers: { TEN: { clues: [], themeEntry: true } },
});

describe("vectors/studio/migrate.json", () => {
  interface MigrateCase {
    readonly name: string;
    readonly given: unknown;
    readonly then: unknown;
  }
  for (const c of readVectors<MigrateCase>("migrate.json"))
    it(c.name, () => {
      const saved = JSON.stringify(c.given);
      expect(migrate(c.given)).toEqual(c.then);
      expect(JSON.stringify(c.given), "what was saved is not touched").toBe(
        saved,
      );
      expect(migrate(c.then)).toEqual(c.then);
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
