// Reading a document a device sent (design/studio/ARCHITECTURE.md sections 4.5, 8 and 9).
import { describe, expect, it } from "vitest";
import type { StudioDocument } from "@crossy/protocol/studio";
import { readDocument } from "./document";
import type { ReadyDocument } from "./document";
import { puzzle } from "./testing";

const ready = (sent: unknown): ReadyDocument => {
  const read = readDocument(sent);
  if ("error" in read) throw new Error(read.error);
  return read;
};

describe("readDocument", () => {
  it("works out the list's columns: counts, and a picture that holds no letter (INV-S10)", () => {
    const document: StudioDocument = puzzle("CATS#", "  Pets  ");
    document.grid.squares[24] = { kind: "void" };
    document.answers = {
      CATS: {
        clues: [
          {
            id: "a",
            parts: [{ t: "Pets" }],
            source: "maker",
            accepted: true,
          },
        ],
      },
    };
    const read = ready(document);
    expect(read).toMatchObject({
      schemaVersion: 1,
      title: "Pets",
      preset: "mini",
      rows: 5,
      cols: 5,
      picture: "oooo#..................._",
    });
    expect(read.progress).toMatchObject({ squares: 23, filled: 4, clued: 1 });
    expect(read.progress.entries).toBeGreaterThan(0);
    expect(read.document).toBe(document);
  });

  it("gives equal documents one digest, whatever the order of their keys", () => {
    const document = puzzle("CAT");
    const turned = Object.fromEntries(Object.entries(document).reverse());
    expect(JSON.stringify(turned)).not.toBe(JSON.stringify(document));
    expect(ready(turned).digest).toBe(ready(document).digest);
    expect(ready(puzzle("CAR")).digest).not.toBe(ready(document).digest);
  });

  it("counts bytes, not characters", () => {
    const plain = ready(puzzle("", "a")).bytes;
    expect(ready(puzzle("", "é")).bytes).toBe(plain + 1);
  });

  it("refuses a broken document with rules and addresses, at most 50", () => {
    expect(readDocument(null)).toEqual({
      error: "DOCUMENT_INVALID",
      problems: [{ rule: "D10", at: "" }],
    });
    const many = puzzle();
    many.grid.squares = many.grid.squares.map(() => ({
      kind: "open",
      locked: true,
    }));
    many.meta = {} as StudioDocument["meta"];
    const few = readDocument(many);
    expect(few).toMatchObject({ error: "DOCUMENT_INVALID" });
    expect((few as { problems: unknown[] }).problems).toHaveLength(27);

    const more = puzzle();
    more.grid = {
      rows: 10,
      cols: 10,
      squares: Array.from({ length: 100 }, () => ({
        kind: "open",
        locked: true,
      })),
    };
    expect(
      (readDocument(more) as { problems: unknown[] }).problems,
    ).toHaveLength(50);
  });

  it("INV-S9: refuses a schema newer than it knows, apart from a broken document", () => {
    expect(readDocument({ ...puzzle(), schemaVersion: 3 })).toEqual({
      error: "SCHEMA_UNKNOWN",
    });
  });

  it("INV-S9: takes a suggested black square, whichever part of Crossy is deployed first", () => {
    const gray = puzzle();
    const squares = [...gray.grid.squares];
    squares[0] = { kind: "block", suggested: true };
    const sent = {
      ...gray,
      schemaVersion: 2,
      grid: { ...gray.grid, squares },
    };
    expect(ready(sent)).toMatchObject({ schemaVersion: 2, document: sent });
    expect(ready(sent).picture.charAt(0)).toBe("#");
  });

  it("INV-S15: keeps a field it does not know, and counts it as content", () => {
    const later = { ...puzzle(), later: { kept: true } };
    expect(ready(later).document).toEqual(later);
    expect(ready(later).digest).not.toBe(ready(puzzle()).digest);
  });
});
