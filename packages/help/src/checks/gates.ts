// Nothing in the help gives a feature away to somebody who does not have it: not a name from its surfaces, not
// its own word, and not a link to what only its people can open.
import { FEATURES } from "@crossy/protocol";
import type { Feature } from "@crossy/protocol";
import { fileOf } from "../article";
import type { Article, Inline, Problem } from "../article";
import { featuresSaidIn } from "../features";
import { CONTENTS } from "../help";
import type { Help } from "../help";
import { nameOn, surfaceOf } from "../names";
import { passagesOf } from "../passages";
import type { Passage } from "../passages";

export const checkGates = (help: Help): readonly Problem[] => [
  ...surfaceProblems(help),
  ...groupProblems(help),
  ...help.articles.flatMap((article) =>
    passagesOf(article).flatMap((passage) =>
      passage.words.flatMap((word) => wordProblems(word, passage, help)),
    ),
  ),
];

function surfaceProblems(help: Help): readonly Problem[] {
  return help.surfaces
    .filter(({ feature }) => feature !== null && !isFeature(feature))
    .map(({ file, feature }) => ({
      rule: "surface-feature",
      where: file,
      message: `The surface belongs to ${feature}, and there is no such feature (packages/protocol/src/features.ts). When a flag is retired its surfaces are everybody's: take the line away, here and in help/.`,
    }));
}

function groupProblems(help: Help): readonly Problem[] {
  return help.groups.flatMap(({ id, title, flag }) => [
    ...saidTo(title, flag === null ? [] : [flag], CONTENTS),
    ...help.articles
      .filter((one) => one.group === id && flag !== null && one.flag !== flag)
      .map((one) => ({
        rule: "group-gated",
        where: `${fileOf(one.slug)}:1`,
        message: `The group ${id} is behind ${flag}, so everything in it is. Give the article flag: ${flag}, or another group.`,
      })),
  ]);
}

function wordProblems(
  word: Inline,
  { where, flags, devices }: Passage,
  help: Help,
): readonly Problem[] {
  switch (word.kind) {
    case "keys":
      return [];
    case "text":
      return saidTo(word.text, flags, where);
    case "link":
      return [
        ...saidTo(word.text, flags, where),
        ...linkProblems(word.to, flags, where, help.articles),
      ];
    case "name": {
      const message = help.names.get(word.key);
      if (message === undefined) return [];
      const feature = help.surfaces.find(
        (one) => one.name === surfaceOf(word.key),
      )!.feature;
      if (feature !== null && isFeature(feature) && !flags.includes(feature))
        return [
          {
            rule: "gated-name",
            where,
            message: `${word.key} belongs to the feature ${feature}, and this part is for everybody. Put the sentence in a part with flag: ${feature}.`,
          },
        ];
      return saidTo(nameOn(message, devices[0]!, word.args), flags, where);
    }
  }
}

/** A text said to people who have `flags`, when it names a feature they may not have. */
const saidTo = (
  text: string,
  flags: readonly Feature[],
  where: string,
): readonly Problem[] =>
  featuresSaidIn(text)
    .filter((features) => !features.some((one) => flags.includes(one)))
    .map(([feature]) => ({
      rule: "gated-word",
      where,
      message: `“${text.trim()}” gives the feature ${feature} away to somebody without that feature. Put the words in a part with flag: ${feature}, or say them another way.`,
    }));

function linkProblems(
  to: string,
  flags: readonly Feature[],
  where: string,
  articles: readonly Article[],
): readonly Problem[] {
  const target = articles.find((one) => one.slug === to);
  if (target === undefined)
    return [
      {
        rule: "link-missing",
        where,
        message: `There is no ${fileOf(to)} to link to. A planned article cannot be linked until it is written.`,
      },
    ];
  if (target.flag === null || flags.includes(target.flag)) return [];
  return [
    {
      rule: "gated-link",
      where,
      message: `${to} is behind ${target.flag}, so for everybody else the link would lead nowhere. Put the sentence in a part with flag: ${target.flag}.`,
    },
  ];
}

const isFeature = (name: string): name is Feature =>
  FEATURES.some((one) => one === name);
