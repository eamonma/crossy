// What the commands and the hook say, as text.
import type { Article, Device, Words } from "./article";
import { fileOf } from "./article";
import { checkNames } from "./checks/names";
import type { Help, Stamp } from "./help";
import { nameOn, surfaceOf } from "./names";
import { passagesOf } from "./passages";
import type { Passage } from "./passages";
import {
  changesSince,
  nameItem,
  saidThen,
  shortcutItem,
  stampOf,
} from "./stamp";
import type { Change } from "./stamp";

const VECTORS = "vectors ";

/** What an article rests on that has changed since it was read, and each sentence that quotes it with the old
 * words and with the new. */
export function readingReport(article: Article, help: Help): string {
  const stamp = help.stamps[article.slug] ?? {};
  const changes = changesSince(stamp, stampOf(article, help));
  const file = fileOf(article.slug);
  if (changes.length === 0) return `Nothing has changed that ${file} rests on.`;
  return [
    `Changed since ${file} was read: ${changes.length}.`,
    ...changes.map((change) => changeReport(change, stamp, article, help)),
    `Read the article against this, put right what is no longer so, and try its steps. Then pnpm help:stamp ${article.slug}.`,
  ].join("\n\n");
}

function changeReport(
  { item, was, now }: Change,
  stamp: Stamp,
  article: Article,
  help: Help,
): string {
  if (item.startsWith(VECTORS))
    return `${item}\n  git log -p -- vectors/${item.slice(VECTORS.length)}`;
  const wasAndNow = (then: string | null, since: string | null) => [
    ...(then === null ? [] : [`was  ${then}`]),
    `now  ${since ?? "(not quoted or watched)"}`,
  ];
  const sentences = passagesOf(article)
    .filter(({ words }) => words.some((word) => itemOf(word) === item))
    .flatMap((passage) => [
      `  ${passage.where}`,
      ...wasAndNow(
        was === null ? null : said(passage, wordsThen(stamp, help)),
        said(passage, wordsNow(help)),
      ).map((line) => `    ${line}`),
    ]);
  return [
    item,
    ...wasAndNow(was, now === "" ? "(gone)" : now).map((line) => `  ${line}`),
    ...sentences,
  ].join("\n");
}

const itemOf = (word: Words[number]): string | null =>
  word.kind === "name"
    ? nameItem(word.key)
    : word.kind === "keys"
      ? shortcutItem(word.shortcut)
      : null;

type Quoted = Extract<Words[number], { kind: "name" | "keys" }>;
type WordsOf = (word: Quoted, device: Device) => string;

const said = ({ words, devices }: Passage, wordsOf: WordsOf): string =>
  words
    .map((word) =>
      word.kind === "text" || word.kind === "link"
        ? word.text
        : `[${wordsOf(word, devices[0]!)}]`,
    )
    .join("");

const wordsNow =
  (help: Help): WordsOf =>
  (word, device) => {
    if (word.kind === "keys")
      return help.shortcuts[word.shortcut] ?? `${word.shortcut}: gone`;
    const message = help.names.get(word.key);
    return message === undefined
      ? `${word.key}: gone`
      : nameOn(message, device, word.args);
  };

const wordsThen =
  (stamp: Stamp, help: Help): WordsOf =>
  (word, device) => {
    const then = stamp[itemOf(word)!];
    if (then === undefined) return wordsNow(help)(word, device);
    return word.kind === "keys" ? then : saidThen(then, device, word.args);
  };

/** Why an article cannot be stamped yet, or null: it quotes or watches what is not there, and a stamp of
 * nothing would say that somebody has read it. */
export function cannotStamp(article: Article, help: Help): string | null {
  const problems = checkNames({ ...help, articles: [article] });
  return problems.length === 0
    ? null
    : [
        ...problems.map(({ where, message }) => `${where}: ${message}`),
        "Not stamped. Put the article right first.",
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
          : `Changed since it was read: ${changed.join(", ")}. Read the article again: pnpm help:read ${article.slug} shows it beside the sentences. Change what is no longer so, then pnpm help:stamp ${article.slug}.`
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
