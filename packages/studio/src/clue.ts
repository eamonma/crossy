import type {
  AnswerRecord,
  Clue,
  CluePart,
  Place,
} from "@crossy/protocol/studio";
import { cut, LIMITS } from "./letters";

const STYLES = ["b", "i", "sub", "sup"] as const;
type TextPart = Extract<CluePart, { t: string }>;

const styleKey = (part: TextPart): string => (part.s ?? []).join();

/**
 * Clue text in its one form (check D8), PROTOCOL.md section 12's run laws 3 to 5: no empty run,
 * styles in order, and neighbours with the same styles joined. Spaces are left alone, so the space
 * a maker has just typed is still there; publishing trims them.
 */
export function normalParts(parts: readonly CluePart[]): CluePart[] {
  const out: CluePart[] = [];
  let left: number = LIMITS.clue;
  for (const part of parts) {
    if ("ref" in part) {
      out.push(part);
      continue;
    }
    const t = cut(part.t, left);
    left -= t.length;
    if (t === "") continue;
    const s = STYLES.filter((style) => part.s?.includes(style));
    const next: TextPart = s.length > 0 ? { t, s } : { t };
    const last = out.at(-1);
    if (last !== undefined && "t" in last && styleKey(last) === styleKey(next))
      out[out.length - 1] = { ...last, t: last.t + t };
    else out.push(next);
  }
  return out;
}

export const isBlank = (clue: Clue): boolean =>
  clue.parts.every((part) => "t" in part && part.t.trim() === "");

/**
 * The clue an answer has: the final one, else the first the maker accepted, else the first. A
 * blank one is no clue. A final clue emptied to be typed again is no clue either: another
 * candidate never stands in for it.
 */
export function shownClue(record: AnswerRecord): Clue | undefined {
  const final = record.clues.find((clue) => clue.id === record.final);
  if (final !== undefined) return isBlank(final) ? undefined : final;
  const written = record.clues.filter((clue) => !isBlank(clue));
  return written.find((clue) => clue.accepted) ?? written[0];
}

/** A clue as plain text. `numberAt` gives an entry's number today, or nothing if it has gone. */
export function clueText(
  parts: readonly CluePart[],
  numberAt: (place: Place) => number | undefined,
): string {
  return parts
    .map((part) => {
      if ("t" in part) return part.t;
      const number = String(numberAt(part.ref) ?? "?");
      if (part.short) return number;
      return `${number} ${part.ref.dir === "across" ? "Across" : "Down"}`;
    })
    .join("");
}
