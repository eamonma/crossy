// An article is read again when something it rests on has changed, and its stamp says so (stamp.ts).
import { fileOf } from "../article";
import type { Article, Problem } from "../article";
import { READ } from "../help";
import type { Help } from "../help";
import { changesSince, stampOf, vectorItem } from "../stamp";
import type { Change } from "../stamp";
import { goneVectors } from "./names";

export function checkReading(help: Help): readonly Problem[] {
  const unread = help.articles.flatMap((article) => {
    const changes = changesSince(
      help.stamps[article.slug],
      stampOf(article, help),
    ).filter((change) => !isMissing(change, article, help));
    if (changes.length === 0) return [];
    const why =
      help.stamps[article.slug] === undefined
        ? "Nobody has read the article against what it rests on."
        : `What the article rests on has changed since it was read: ${changes.map((one) => one.item).join(", ")}.`;
    return [
      {
        rule: "unread",
        where: fileOf(article.slug),
        message: `${why} Run pnpm help:read ${article.slug}, read the article against what it shows, then run pnpm help:stamp ${article.slug} and commit ${READ}.`,
      },
    ];
  });
  const gone = Object.keys(help.stamps)
    .filter((slug) => !help.articles.some((one) => one.slug === slug))
    .map((slug) => ({
      rule: "stamp-unknown",
      where: READ,
      message: `There is no article ${slug}. Take its entry away.`,
    }));
  return [...unread, ...gone];
}

/** What is not there any more is told by checks/names.ts, which says what to do about it. */
const isMissing = (
  { item, now }: Change,
  article: Article,
  help: Help,
): boolean =>
  now === "" ||
  goneVectors(article, help).some((watched) =>
    `${item}/`.startsWith(`${vectorItem(watched)}/`),
  );
