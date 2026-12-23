// A definition's codes in words. The definitions themselves are the dictionaries' own text.
import { Copy } from "@crossy/copy/studio";
import { formOf } from "@crossy/definitions";
import type { Definition, WordForm, WordKind } from "@crossy/definitions";

const text = Copy.studioClues.definition;

export const kindText = (kind: WordKind): string => text.kind[kind];
export const formText = (form: WordForm, word: string): string =>
  text.form[form]({ word });

/** What the entry is a form of: "plural of toe, or form of the verb toe". Null for a plain word.
 * `brief` gives the first alone. */
export function formLine(definition: Definition, brief = false): string | null {
  const line = formOf(definition);
  if (line === null) return null;
  const first = formText(line.form, line.headword);
  return line.also === null || brief
    ? first
    : text.form.either({
        first,
        second: formText(line.also.form, line.also.headword),
      });
}
