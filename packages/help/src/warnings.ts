// What is worth a second look, said and never refused: whether an article is too long, or a word too loose, is
// for somebody to judge (help/WRITING.md).
import { DEVICES, fileOf } from "./article";
import type { Help } from "./help";
import { passagesOf } from "./passages";

/** More words than this for one reader are worth a second look. */
export const LONG = 250;

/** Words that often stand where the exact one should. */
const LOOSE = /\b(something|anything|a thing)\b/i;

export const warningsOf = (help: Help): readonly string[] => [
  ...longArticles(help),
  ...looseWords(help),
];

const longArticles = (help: Help): readonly string[] =>
  help.articles.flatMap((article) => {
    const passages = passagesOf(article);
    const words = Math.max(
      ...DEVICES.map((device) =>
        passages
          .filter(({ devices }) => devices.includes(device))
          .flatMap((passage) => passage.words)
          // A name or a link counts as one, whatever it says.
          .reduce(
            (n, word) =>
              n +
              (word.kind === "text"
                ? word.text.split(/\s+/).filter((one) => one !== "").length
                : 1),
            0,
          ),
      ),
    );
    return words > LONG
      ? [
          `${fileOf(article.slug)} has ${words} words for one reader. Should part of the article be a page of its own?`,
        ]
      : [];
  });

const looseWords = (help: Help): readonly string[] =>
  help.articles.flatMap((article) =>
    passagesOf(article).flatMap(({ where, words }) =>
      words.flatMap((word) => {
        const loose = word.kind === "text" ? LOOSE.exec(word.text)?.[1] : null;
        return loose == null
          ? []
          : [`${where} says “${loose}”. Is there an exact word?`];
      }),
    ),
  );
