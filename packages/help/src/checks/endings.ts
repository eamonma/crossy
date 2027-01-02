// No sentence ends in "it" (help/WRITING.md): the last word is the strongest place in a sentence, and an exact
// word belongs there.
import type { Problem } from "../article";
import { CONTENTS, COVERAGE } from "../help";
import type { Help } from "../help";
import { passagesOf } from "../passages";

/** The word at the end of a text or before the mark that ends a sentence, any quotes round it aside. */
const ENDS_IN_IT = /\bit["”’)]*(?=[.?!]|$)/i;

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
  return texts
    .filter(({ text }) => ENDS_IN_IT.test(text.trim()))
    .map(({ where, text }) => ({
      rule: "ends-in-it",
      where,
      message: `A sentence ends in “it”: “${text.trim()}” Say what it is, or find the verb that says what happens.`,
    }));
}
