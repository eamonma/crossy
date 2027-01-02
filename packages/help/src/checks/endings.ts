// No sentence ends in "it" (help/WRITING.md): the last word is the strongest place in a sentence, and an exact
// word belongs there.
import type { Problem } from "../article";
import { CONTENTS, COVERAGE } from "../help";
import type { Help } from "../help";
import { passagesOf } from "../passages";

/** A sentence whose last word is "it", with the mark that ends the sentence and any quotes round the word. */
const ENDS_IN_IT = /[^.?!]*\bit["”’)]*(?:[.?!]|$)/i;

export function checkEndings(help: Help): readonly Problem[] {
  const texts = [
    ...help.articles.flatMap(passagesOf).map(({ where, words }) => ({
      where,
      // What a name says is the catalogue's business. Here it is only a word that is not "it".
      text: words
        .map((word) =>
          word.kind === "text" || word.kind === "link" ? word.text : "•",
        )
        .join(""),
    })),
    ...help.groups.map(({ title }) => ({ where: CONTENTS, text: title })),
    ...Object.values(help.planned).map((text) => ({ where: COVERAGE, text })),
  ];
  return texts.flatMap(({ where, text }) => {
    const sentence = ENDS_IN_IT.exec(text.trim())?.[0].trim();
    return sentence === undefined
      ? []
      : [
          {
            rule: "ends-in-it",
            where,
            message: `“${sentence}” ends in “it”. Name what it is, or find the verb that says what happens.`,
          },
        ];
  });
}
