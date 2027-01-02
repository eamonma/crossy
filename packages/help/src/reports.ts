// What the commands and the hook say, as text.
import type { Article, Words } from "./article";
import { fileOf } from "./article";
import { checkNames } from "./checks/names";
import type { Help, Stamp } from "./help";
import { nameOn, surfaceOf } from "./names";
import { passagesOf } from "./passages";
import type { Passage } from "./passages";
import { changesSince, nameItem, shortcutItem, stampOf } from "./stamp";
import type { Change } from "./stamp";

const VECTORS = "vectors ";

/** What an article rests on that has changed since it was read, each beside the sentences that quote the name. */
export function readingReport(article: Article, help: Help): string {
  const changes = changesSince(
    help.stamps[article.slug],
    stampOf(article, help),
  );
  const file = fileOf(article.slug);
  if (changes.length === 0) return `Nothing has changed that ${file} rests on.`;
  return [
    `${file} rests on ${changes.length} that changed since it was read.`,
    ...changes.map((change) => changeReport(change, article, help)),
  ].join("\n\n");
}

function changeReport(change: Change, article: Article, help: Help): string {
  const { item, was, now } = change;
  const sentences = passagesOf(article)
    .filter(({ words }) => words.some((word) => itemOf(word) === item))
    .map((passage) => `  ${passage.where}  ${sentenceOf(passage, help)}`);
  const how = item.startsWith(VECTORS)
    ? [`  git log -p -- vectors/${item.slice(VECTORS.length)}`]
    : [
        `  was  ${was ?? "(not quoted or watched)"}`,
        `  now  ${now ?? "(not quoted or watched)"}`,
      ];
  return [item, ...how, ...sentences].join("\n");
}

const itemOf = (word: Words[number]): string | null =>
  word.kind === "name"
    ? nameItem(word.key)
    : word.kind === "keys"
      ? shortcutItem(word.shortcut)
      : null;

const sentenceOf = ({ words, devices }: Passage, help: Help): string =>
  words
    .map((word) => {
      switch (word.kind) {
        case "text":
        case "link":
          return word.text;
        case "keys":
          return `[${help.shortcuts[word.shortcut] ?? word.shortcut}]`;
        case "name": {
          const message = help.names.get(word.key);
          return `[${message === undefined ? word.key : nameOn(message, devices[0]!, word.args)}]`;
        }
      }
    })
    .join("");

/** Why an article cannot be stamped yet, or null: it quotes or watches what is not there, and a stamp of
 * nothing would say that somebody has read it. */
export function cannotStamp(article: Article, help: Help): string | null {
  const problems = checkNames({ ...help, articles: [article] });
  return problems.length === 0
    ? null
    : [
        ...problems.map(({ where, message }) => `${where}: ${message}`),
        "Not stamped. Put the article right, then read it again.",
      ].join("\n");
}

/** help/read.json with this article read as it now stands. */
export function stampsWith(article: Article, help: Help): string {
  const stamps: [string, Stamp | undefined][] = help.articles.map((one) => [
    one.slug,
    one === article ? stampOf(one, help) : help.stamps[one.slug],
  ]);
  return `${JSON.stringify(
    Object.fromEntries(stamps.filter(([, stamp]) => stamp !== undefined)),
    null,
    2,
  )}\n`;
}

export const plannedReport = (help: Help): string =>
  Object.entries(help.planned)
    .map(([slug, title]) => {
      const surfaces = Object.entries(help.coverage).flatMap(
        ([surface, covered]) =>
          "articles" in covered && covered.articles.includes(slug)
            ? [surface]
            : [],
      );
      return surfaces.length === 0
        ? `${slug}  ${title}`
        : `${slug}  ${title} (${surfaces.join(", ")})`;
    })
    .join("\n");

/** What whoever has just edited copy/<surface>.yaml should know, or null when no article rests on that surface. */
export function editReport(surface: string, help: Help): string | null {
  const file = `copy/${surface}.yaml`;
  const isOf = (item: string) =>
    item.startsWith(nameItem("")) &&
    surfaceOf(item.slice(nameItem("").length)) === surface;
  const articles = help.articles.flatMap((article) => {
    const now = stampOf(article, help);
    if (!Object.keys(now).some(isOf)) return [];
    const changed = changesSince(help.stamps[article.slug], now)
      .map((one) => one.item)
      .filter(isOf);
    return [
      `${file} is quoted or watched by ${fileOf(article.slug)}. ${
        changed.length === 0
          ? "Nothing that it quotes has changed."
          : `Changed since it was read: ${changed.join(", ")}. Read the article again with pnpm help:read ${article.slug}, and change its steps if they are no longer so.`
      }`,
    ];
  });
  const uncovered =
    surface in help.coverage
      ? []
      : [
          `help/coverage.yaml has no line for ${surface}. Name the article that covers it, add a planned one, or say why it needs none.`,
        ];
  const lines = [...articles, ...uncovered];
  return lines.length === 0 ? null : lines.join("\n");
}
