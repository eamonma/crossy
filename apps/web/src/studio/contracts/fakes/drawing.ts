// A puzzle from a drawing and back, for tests and lab pages.
import { createDocument } from "@crossy/studio";
import type { NewPuzzleOptions } from "@crossy/studio";
import { fromFill, toFill } from "@crossy/protocol/studio";
import type { Square, StudioDocument } from "@crossy/protocol/studio";

/** A document from drawn rows: "." empty, "#" black, a letter filled. */
export function drawn(
  rows: readonly string[],
  options: Partial<NewPuzzleOptions> = {},
): StudioDocument {
  const document = createDocument({
    rows: rows.length,
    cols: rows[0]?.length ?? 0,
    preset: "custom",
    symmetry: "none",
    ...options,
  });
  const squares = [...rows.join("")].map((c): Square => {
    if (c === "#") return { kind: "block" };
    return c === "." ? { kind: "open" } : { kind: "open", fill: toFill(c) };
  });
  return { ...document, grid: { ...document.grid, squares } };
}

/** The grid as drawn rows, for reading in a test. A rebus shows its first letter. */
export function drawing(document: StudioDocument): string[] {
  const { rows, cols, squares } = document.grid;
  const all = squares
    .map((square) => {
      if (square.kind !== "open") return square.kind === "block" ? "#" : " ";
      return square.fill === undefined ? "." : fromFill(square.fill).charAt(0);
    })
    .join("");
  return Array.from({ length: rows }, (_, r) =>
    all.slice(r * cols, (r + 1) * cols),
  );
}
