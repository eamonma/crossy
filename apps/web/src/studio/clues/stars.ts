// Stars at the start of theme clues, which a revealer points at: "the starred clues". What counts as
// a star is what a solver's board reads as one (ui/clueRefs.ts, DESIGN.md D26), so a star typed by hand
// is the same star. Pure, but for `setStars`.
import { clueText, normalParts } from "@crossy/studio";
import {
  isStarred as hasStar,
  referencesStarredClues,
} from "../../ui/clueRefs";
import type { StudioStore } from "../contracts";
import { recordOf, shownClue } from "./answers";
import type { Answers, Clue, CluePart, EntryView, Letters } from "./model";
import { seeIn } from "./splits";

/** A clue as a star or the words "starred clues" are looked for. No number matters to either. */
const textOf = (parts: readonly CluePart[]): string => clueText(parts, () => 0);

export const isStarred = (parts: readonly CluePart[]): boolean =>
  hasStar(textOf(parts));

/** Whether a clue speaks of the starred clues. */
export const namesStarred = (parts: readonly CluePart[]): boolean =>
  referencesStarredClues(textOf(parts));

export function withStar(parts: readonly CluePart[], on: boolean): CluePart[] {
  if (isStarred(parts) === on) return [...parts];
  if (on) return normalParts([{ t: "*" }, ...parts]);
  const rest = [...parts];
  for (let first = rest[0]; first !== undefined; first = rest[0]) {
    if (!("t" in first)) break;
    const t = first.t.replace(/^[\s*]+/, "");
    if (t !== "") {
      rest[0] = { ...first, t };
      break;
    }
    rest.shift();
  }
  return normalParts(rest);
}

interface Shown {
  readonly letters: Letters;
  readonly clue: Clue;
}
export interface Stars {
  /** The clues of theme entries that have no star. */
  readonly without: readonly Shown[];
  /** Every clue in the grid that has one, whoever put it there. */
  readonly starred: readonly Shown[];
}

/** The revealer names the stars and wears none, and "See 17-Across" is not where a theme answer's
 * clue is. */
export function starsIn(
  entries: readonly EntryView[],
  answers: Answers,
): Stars {
  const without = new Map<Letters, Shown>();
  const starred = new Map<Letters, Shown>();
  for (const entry of entries) {
    const clue = shownClue(recordOf(answers, entry));
    if (entry.letters === null || clue === null) continue;
    const shown = { letters: entry.letters, clue };
    if (isStarred(clue.parts)) starred.set(entry.letters, shown);
    else if (
      entry.themeEntry &&
      !entry.revealer &&
      seeIn(clue.parts).length === 0
    )
      without.set(entry.letters, shown);
  }
  return { without: [...without.values()], starred: [...starred.values()] };
}

/** Star every theme clue, or take the star off every clue that has one. One step to undo. */
export function setStars(studio: StudioStore, on: boolean): void {
  const { view, document } = studio.read();
  const { without, starred } = starsIn(view.entries, document.answers);
  const join = `stars:${crypto.randomUUID()}`;
  for (const { letters, clue } of on ? without : starred)
    studio.run(
      {
        type: "editClue",
        letters,
        clueId: clue.id,
        parts: withStar(clue.parts, on),
      },
      { join },
    );
}
