// What a save comes to, decided without a database (PROTOCOL.md section 12c, "Saving").
import { describe, expect, it } from "vitest";
import { decideCreate, decideSave } from "./saving";

const stored = {
  revision: 7,
  schemaVersion: 1,
  digest: "stored",
  deletedAt: null,
};
const trashed = { ...stored, deletedAt: new Date(0) };
const same = { digest: "stored", schemaVersion: 1 };
const other = { digest: "other", schemaVersion: 1 };

describe("decideSave (INV-S6)", () => {
  it("writes over the revision it names, and nothing else", () => {
    expect(decideSave(stored, 7, other)).toBe("write");
    for (const revision of [1, 6, 8])
      expect(decideSave(stored, revision, other)).toEqual({
        error: "REVISION_MISMATCH",
        revision: 7,
      });
  });

  it("answers a repeated save as done, whatever revision it names", () => {
    for (const revision of [1, 6, 7, 8])
      expect(decideSave(stored, revision, same)).toBe("alreadyApplied");
  });

  it("refuses a puzzle that is not there or in the trash, a repeated save included", () => {
    expect(decideSave(null, 7, other)).toEqual({
      error: "STUDIO_PUZZLE_NOT_FOUND",
    });
    for (const document of [same, other])
      expect(decideSave(trashed, 7, document)).toEqual({
        error: "PUZZLE_DELETED",
      });
  });

  it("INV-S9: an older client never writes over a newer document", () => {
    const newer = { ...stored, schemaVersion: 2 };
    for (const revision of [6, 7])
      expect(decideSave(newer, revision, other)).toEqual({
        error: "SCHEMA_TOO_OLD",
      });
    expect(decideSave(stored, 7, { ...other, schemaVersion: 2 })).toBe("write");
  });
});

describe("decideCreate", () => {
  it("creates what is not there, and answers a repeated create as done", () => {
    expect(decideCreate(null, other)).toBe("write");
    expect(decideCreate(stored, same)).toBe("alreadyApplied");
  });

  it("refuses the maker's own id with another document, or in the trash", () => {
    expect(decideCreate(stored, other)).toEqual({
      error: "REVISION_MISMATCH",
      revision: 7,
    });
    expect(decideCreate(trashed, same)).toEqual({ error: "PUZZLE_DELETED" });
  });
});
