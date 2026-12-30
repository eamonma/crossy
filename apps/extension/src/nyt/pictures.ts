// The pictures an NYT v6 document names. `body[0].overlays` says which there are, one for the board from the
// start and one for the board once it is solved, each by its place in the document's `assets`, from 1.
import type { NamedPicture } from "../envelope";

const PLACES = [
  ["beforeStart", "board"],
  ["afterSolve", "ending"],
] as const;

const at = (value: unknown, key: string | number): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string | number, unknown>)[key]
    : undefined;

export function namedByNyt(document: unknown): readonly NamedPicture[] {
  const overlays = at(at(at(document, "body"), 0), "overlays");
  return PLACES.flatMap(([name, place]) => {
    const number = at(overlays, name);
    const url =
      typeof number === "number"
        ? at(at(at(document, "assets"), number - 1), "uri")
        : undefined;
    return typeof url === "string" ? [{ place, url }] : [];
  });
}
