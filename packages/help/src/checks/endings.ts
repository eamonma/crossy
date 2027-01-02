// No sentence trails off in "in it", "on it" and the like (help/WRITING.md). The copy lint holds the names on
// the screen to the same pattern.
import { ENDS_LOOSELY } from "@crossy/copy/catalog";
import type { Problem } from "../article";
import { CONTENTS, COVERAGE } from "../help";
import type { Help } from "../help";
import { passagesOf } from "../passages";

export function checkEndings(help: Help): readonly Problem[] {
  const texts = [
    ...help.articles.flatMap(passagesOf).map(({ where, words }) => ({
      where,
      // What a name says is the catalogue's business. Here it is only a word.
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
    .filter(({ text }) => ENDS_LOOSELY.test(ended(text)))
    .map(({ where, text }) => ({
      rule: "ends-in-it",
      where,
      message: `“${text.trim()}” has a sentence that trails off, as in “in it”. Use the exact word.`,
    }));
}

/** A heading or a title has no mark at its end, and is a sentence all the same. */
const ended = (text: string): string =>
  /[.?!…:]["”’)]*$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
