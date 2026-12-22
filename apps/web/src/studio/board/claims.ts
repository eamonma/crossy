// Every corner the Studio's features ask for. A new mark is one line here and one row in glyphs.tsx.
import type { Claim } from "../../grid/corners";
import type { GridSlices } from "../contracts";
import type { StudioGlyph } from "./glyphs";
import type { BoardMarks } from "../contracts";

/** From this many letters a count tells nobody anything: nearly the whole alphabet fits. */
const PLENTY = 20;

export function studioClaims(
  {
    structure,
    notes,
    loneLocks,
  }: Pick<GridSlices, "structure" | "notes" | "loneLocks">,
  { errors, warnings, counts, wrong, unfinished }: BoardMarks,
): readonly Claim<StudioGlyph>[] {
  const claims: Claim<StudioGlyph>[] = [];
  for (const [square, number] of structure.numbers)
    claims.push({ square, kind: "number", text: String(number) });
  for (const square of errors) claims.push({ square, kind: "error" });
  for (const square of wrong ?? []) claims.push({ square, kind: "wrong" });
  for (const square of unfinished ?? [])
    claims.push({ square, kind: "unfinished" });
  for (const square of warnings) claims.push({ square, kind: "warning" });
  for (const [square, count] of counts)
    if (count < PLENTY)
      claims.push({ square, kind: "count", text: String(count) });
  for (const square of notes) claims.push({ square, kind: "note" });
  for (const square of loneLocks) claims.push({ square, kind: "lock" });
  return claims;
}
