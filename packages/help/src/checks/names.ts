// Every name and shortcut an article quotes or watches is on the screens it speaks of.
import type { Message } from "@crossy/copy/catalog";
import { referencedArgs } from "@crossy/copy/message";
import { DEVICES, fileOf } from "../article";
import type { Article, Device, Inline, Problem } from "../article";
import type { Help } from "../help";
import { nameOn } from "../names";
import { passagesOf } from "../passages";
import type { Passage } from "../passages";
import { holds } from "../stamp";

export const checkNames = (help: Help): readonly Problem[] =>
  help.articles.flatMap((article) => [
    ...passagesOf(article).flatMap((passage) =>
      passage.words.flatMap((word) => wordProblems(word, passage, help)),
    ),
    ...watchProblems(article, help),
  ]);

function wordProblems(
  word: Inline,
  { where, devices }: Passage,
  help: Help,
): readonly Problem[] {
  if (word.kind === "keys")
    return word.shortcut in help.shortcuts
      ? []
      : [
          {
            rule: "shortcut-missing",
            where,
            message: `There is no shortcut ${word.shortcut}. Their ids are in help/shortcuts.json.`,
          },
        ];
  if (word.kind !== "name") return [];
  const message = help.names.get(word.key);
  if (message === undefined)
    return [
      {
        rule: "name-missing",
        where,
        message: `copy/ has no ${word.key}. Quote the name that stands on the screen now, or write the step again if the button has gone.`,
      },
    ];
  return (
    argumentProblem(word.key, message, word.args, where) ??
    deviceProblem(word.key, message, word.args, devices, where) ??
    []
  );
}

function argumentProblem(
  key: string,
  message: Message,
  args: Readonly<Record<string, string>>,
  where: string,
): readonly Problem[] | null {
  const takes = [...referencedArgs(message.parts)];
  const given = Object.keys(args);
  if (takes.length === given.length && takes.every((one) => one in args))
    return null;
  return [
    {
      rule: "name-arguments",
      where,
      message:
        takes.length === 0
          ? `${key} takes no arguments. Write {${key}}.`
          : `${key} takes ${takes.join(" and ")}. Write {${key} ${takes.map((one) => `${one}=…`).join(" ")}}.`,
    },
  ];
}

function deviceProblem(
  key: string,
  message: Message,
  args: Readonly<Record<string, string>>,
  devices: readonly Device[],
  where: string,
): readonly Problem[] | null {
  const shown = DEVICES.filter((one) => message.platforms.includes(one));
  const without = devices.filter((one) => !shown.includes(one));
  if (shown.length === 0)
    return [
      {
        rule: "name-platform",
        where,
        message: `${key} is shown only by ${message.platforms.join(" and ")}, and an article speaks of ${DEVICES.join(", ")}.`,
      },
    ];
  if (without.length > 0)
    return [
      {
        rule: "name-platform",
        where,
        message: `${key} is never shown on ${without.join(" or ")}, and this part speaks of ${devices.join(", ")}. Put the sentence in a part with platform: ${shown.join(", ")}.`,
      },
    ];
  const texts = new Set(devices.map((one) => nameOn(message, one, args)));
  if (texts.size === 1) return null;
  return [
    {
      rule: "name-differs",
      where,
      message: `${key} reads ${devices.map((one) => `“${nameOn(message, one, args)}” on ${one}`).join(", ")}. Give each its own part, or its own answer.`,
    },
  ];
}

/** The watched vectors of which no file is left. */
export const goneVectors = (article: Article, help: Help): readonly string[] =>
  article.watches.vectors.filter(
    (watched) => ![...help.vectors.keys()].some((path) => holds(watched, path)),
  );

function watchProblems(article: Article, help: Help): readonly Problem[] {
  const gone = [
    ...article.watches.keys.filter((key) => !help.names.has(key)),
    ...goneVectors(article, help),
  ];
  return gone.map((watched) => ({
    rule: "watch-missing",
    where: `${fileOf(article.slug)}:1`,
    message: `The article watches ${watched}, which is neither a key in copy/ nor a file or folder in vectors/. Name what pins the rule now.`,
  }));
}
