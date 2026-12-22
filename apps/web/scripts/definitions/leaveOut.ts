// What is left out of the definitions: slurs, by the hashed list the word lists use too
// (packages/fill/words/excluded.txt), and by what the dictionaries say themselves. A word with an
// ordinary sense as well keeps that one. Crude words that are not slurs stay, with their labels.
import type {
  EntryRecord,
  GroupRecord,
} from "../../src/studio/definitions/meaning";
import { spell } from "../../src/studio/definitions/meaning";
import type { DefinitionSet } from "./files";

/** Words for a people, a faith, an orientation or a disability, as the dictionaries write them. */
const PEOPLE =
  "(?:homosexual|gay|lesbian|effeminate|bisexual|trans(?:gender|sexual)?|trans-identified|non-binary" +
  "|Jew(?:ish)?|non-Jewish|Muslims?|Muhammad|(?:Roman )?Catholics?|Hindus?|Sikhs?" +
  "|blacks?|white|nonblack|non-white|dark-skinned|racial|ethnic" +
  "|(?:Southeast |East |South )?Asian|African|Afrikaner|Aboriginal|Indian?|Native American" +
  "|North American|Mexican|Hispanic|Irish(?:man)?|Italian|German|French(?:man)?|Dutch|Polish|Hungarian" +
  "|Russian|Chinese|Japanese|Korean|Sami|Romani|Arab|Caucasian|Englishman" +
  "|autistic|mentally ill|cerebral palsy|feeble-minded)";

/** The text says so: "(ethnic slur) ...", "an offensive term for ...". */
const ETHNIC_SLUR = /\(ethnic slur\)/i;
const TERM_FOR = new RegExp(
  `\\b(?:offensive|derogatory)\\b[^,;]*\\b(?:term|name)s? (?:for|used by) .*\\b${PEOPLE}\\b` +
    `|\\bterm for ${PEOPLE}\\b.*\\bconsidered offensive\\b`,
  "i",
);
/** Labelled offensive: the first words name the people. */
const OPENS_WITH = new RegExp(
  `^(?:[^\\s:]+[\\s:]+){0,7}?\\(?${PEOPLE}\\b`,
  "i",
);
/** Labelled derogatory only: a people is all it names, so politicians and accents are not caught. */
const ONLY_NAMES = new RegExp(
  `^(?:Synonym of [^:]+: )?(?:(?:an?|any) (?:[\\w()-]+,? ){0,3}?)?${PEOPLE}` +
    `(?: (?:or [\\w-]+ )?(?:man|woman|person|male))?(?: \\(of a man\\))?\\s*(?:$|[.,;])`,
  "i",
);

/** Whether a sense, as [text, ...labels], is a slur. */
export function isSlurSense([
  text = "",
  ...labels
]: readonly string[]): boolean {
  if (labels.includes("slur") || ETHNIC_SLUR.test(text)) return true;
  if (TERM_FOR.test(text)) return true;
  if (labels.includes("offensive")) return OPENS_WITH.test(text);
  return labels.includes("derogatory") && ONLY_NAMES.test(text);
}

export interface LeftOut {
  /** Words on the hashed list. */
  readonly listed: number;
  /** Senses that are slurs, in words that are not on it. */
  readonly senses: number;
  /** Words with nothing left after that. */
  readonly emptied: number;
  /** Phrases nobody defines that hold a listed word. */
  readonly phrases: number;
}

export function leaveOut(
  set: DefinitionSet,
  isListed: (letters: string) => boolean,
): { kept: DefinitionSet; counts: LeftOut } {
  const listed = new Set<string>();
  const emptied = new Set<string>();
  let senses = 0;
  let phrases = 0;
  const kept = {
    o: {} as Record<string, EntryRecord>,
    w: {} as Record<string, EntryRecord>,
    n: {} as Record<string, readonly (readonly [string, string, string])[]>,
    r: {} as Record<string, string>,
  };
  const passes = (letters: string): boolean => {
    if (!isListed(letters)) return true;
    listed.add(letters);
    return false;
  };

  for (const shard of ["o", "w"] as const)
    for (const [letters, entry] of Object.entries(set[shard])) {
      if (!passes(letters)) continue;
      const groups = (entry.g ?? []).flatMap((group): GroupRecord[] => {
        const [headword, kind, form, glosses] = group;
        const fine = isListed(spell(headword))
          ? []
          : glosses.filter((gloss) => !isSlurSense(gloss));
        senses += glosses.length - fine.length;
        return fine.length > 0 ? [[headword, kind, form, fine]] : [];
      });
      if (groups.length > 0) kept[shard][letters] = { ...entry, g: groups };
      else emptied.add(letters);
    }
  for (const [letters, names] of Object.entries(set.n))
    if (passes(letters)) kept.n[letters] = names;
  for (const letters of [...emptied])
    if (letters in kept.o || letters in kept.w || letters in kept.n)
      emptied.delete(letters);

  // Not the words emptied above: one may be a first name too, and a phrase that holds it a person's.
  const holds = (word: string): boolean =>
    isListed(word) || (word.endsWith("S") && isListed(word.slice(0, -1)));
  for (const [letters, reading] of Object.entries(set.r)) {
    if (!passes(letters) || emptied.has(letters) || reading === "") continue;
    if (reading.split(/[\s-]+/).some((word) => holds(spell(word))))
      phrases += 1;
    else kept.r[letters] = reading;
  }
  return {
    kept,
    counts: {
      listed: listed.size,
      senses,
      emptied: emptied.size,
      phrases,
    },
  };
}
