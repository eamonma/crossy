// The clue warnings in words. checks.ts finds them.
import { Copy } from "@crossy/copy/studio";
import { Copy as Shared } from "@crossy/copy/web";
import { joinList } from "../../ui/listJoin";
import type { ClueWarning } from "./checks";
import type { EntryView } from "./model";

const text = Copy.studioClues.warning;

/** "14 Across". */
export const entryName = (entry: Pick<EntryView, "number" | "dir">): string =>
  Shared.solve.clueName({ number: entry.number, direction: entry.dir });
/** "14A". */
export const entryTag = (entry: Pick<EntryView, "number" | "dir">): string =>
  Shared.solve.clueTag({ number: entry.number, direction: entry.dir });

/** Entries named before the list is cut short. */
const NAMED = 3;

function namesOf(
  indexes: readonly number[],
  entries: readonly EntryView[],
): string {
  const names = indexes.slice(0, NAMED).map((i) => entryName(entries[i]!));
  const more = indexes.length - names.length;
  return joinList(more > 0 ? [...names, text.more({ count: more })] : names);
}

export function warningText(
  warning: ClueWarning,
  entries: readonly EntryView[],
): string {
  switch (warning.code) {
    case "containsAnswer":
      return warning.how === "spelled"
        ? text.containsAnswer.spelled
        : text.containsAnswer[warning.how]({ word: warning.word });
    case "sameClue":
      return text.sameClue({
        entries: namesOf(warning.entries, entries),
        count: warning.entries.length,
      });
    case "repeatedWord": {
      const { word } = warning;
      const names = namesOf(warning.entries, entries);
      return warning.crosses
        ? text.repeatedWordCrossing({ entry: names, word })
        : text.repeatedWord({
            entries: names,
            word,
            count: warning.entries.length,
          });
    }
    case "namesAnswer": {
      const entry = entryName(entries[warning.entry]!);
      return warning.part
        ? text.namesPart({ word: warning.word.toUpperCase(), entry })
        : text.namesAnswer({ answer: warning.letters, entry });
    }
    case "notPlural":
      return text.notPlural({ answer: warning.letters });
    case "notPast":
      return text.notPast({ answer: warning.letters });
    case "abbreviation":
      return text.abbreviation({ answer: warning.letters });
    case "long":
      return text.long({ lines: warning.lines });
    case "referenceGone":
      return text.referenceGone;
    case "referenceSelf":
      return text.referenceSelf;
    case "referenceChanged":
      return text.referenceChanged({
        entry: entryName(entries[warning.entry]!),
        answer: warning.was,
      });
    case "referenceMissing":
      return text.referenceMissing({ entry: entryName(warning) });
    case "seeUnanswered":
      return text.seeUnanswered({ entry: entryName(entries[warning.entry]!) });
    case "starsMissing":
      return warning.count > 0
        ? text.starsMissing({ count: warning.count })
        : text.starsNone;
    case "endsWithPeriod":
      return text.endsWithPeriod;
    case "startsLowerCase":
      return text.startsLowerCase;
    case "themeMark":
      return warning.missing ? text.themeMark.missing : text.themeMark.only;
    case "copiesDefinition": {
      const said =
        warning.count === null
          ? text.copiesAll
          : text.copiesRun({ count: warning.count, words: warning.words });
      return warning.source === "wiktionary"
        ? `${said} ${text.copiesLicense}`
        : said;
    }
  }
}

/** The entry a warning is also about, to go to. */
export function warningTarget(warning: ClueWarning): number | null {
  switch (warning.code) {
    case "sameClue":
    case "repeatedWord":
      return warning.entries[0] ?? null;
    case "namesAnswer":
    case "referenceChanged":
    case "seeUnanswered":
      return warning.entry;
    default:
      return null;
  }
}
