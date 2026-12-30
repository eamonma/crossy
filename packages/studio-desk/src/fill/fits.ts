// What the list of words that fit an entry says above and below itself.
import { Copy } from "@crossy/copy/studio";
import { samePlace } from "../autofill/entries";
import type { EntryView, PuzzleView, Survey, WordsState } from "../contracts";
import { namer } from "../names";

const { fill } = Copy.studioWords;

export interface FitWords {
  /** How many words fit. Null for an entry that has a word, whose list is of others to have in its
   * place: nobody has counted those. */
  readonly heading: string | null;
  /** Why none does, or why they cannot be tried. */
  readonly why: string | null;
  /** What to say where the list is empty. */
  readonly none: string | null;
}

export function fitWords(
  entry: EntryView,
  survey: Survey | null,
  { question, list, status }: WordsState,
  view: Pick<PuzzleView, "entries">,
): FitWords {
  const facts = survey?.entries.find(({ place }) => samePlace(place, entry));
  const total = facts?.remaining ?? facts?.wordsThatFit ?? null;
  const filled = entry.letters !== null;
  const stuck =
    survey?.fillable === "no" &&
    survey.stuck !== null &&
    !samePlace(survey.stuck, entry)
      ? survey.stuck
      : null;
  const mine = question !== null && samePlace(question.entry, entry);
  const others = mine ? list.filter(({ word }) => word !== entry.letters) : [];
  const good = others.filter(({ works }) => works !== "no");
  const counted = !filled && total !== null;
  return {
    heading: !counted
      ? null
      : total === 0
        ? fill.noneFit
        : fill.count({ count: total }),
    why: !counted
      ? null
      : stuck !== null
        ? fill.blocked({ entry: namer(view)(stuck) })
        : total === 0 && (facts?.wordsThatFit ?? 0) > 0
          ? fill.noneWork
          : null,
    none:
      !mine || status === "idle"
        ? null
        : status === "looking"
          ? others.length === 0
            ? fill.looking
            : null
          : good.length > 0
            ? null
            : others.length > 1
              ? fill.noneOfFirst({ count: others.length })
              : question.like !== undefined
                ? fill.filterNone({ letters: question.like })
                : filled
                  ? fill.noOthers
                  : null,
  };
}
