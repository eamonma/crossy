// What a site says that somebody without a feature should not have been told: any title, sentence, name,
// address or word of the crossword that is behind it, and the feature's own word.
import { webText } from "@crossy/copy/typography";
import { FEATURES } from "@crossy/protocol";
import type { Feature } from "@crossy/protocol";
import { featuresSaidIn } from "./features";
import type { Help } from "./help";
import { nameOn } from "./names";
import { flagsOf, passagesOf } from "./passages";
import type { Passage } from "./passages";
import { addressesOf } from "./site";
import type { Site, SiteWords } from "./site";

export function leaksIn(
  site: Site,
  help: Help,
  features: readonly Feature[],
): readonly string[] {
  const said = saidBy(site);
  const isHidden = (flags: readonly Feature[]) =>
    flags.some((flag) => !features.includes(flag));

  const shown = new Set<string>();
  const hidden = new Set<string>();
  for (const article of help.articles) {
    if (isHidden(flagsOf(article))) hidden.add(article.slug).add(article.entry);
    for (const passage of passagesOf(article))
      for (const text of textsOf(passage, help))
        (isHidden(passage.flags) ? hidden : shown).add(text);
  }
  for (const { title, flag } of help.groups)
    (isHidden(flagsOf({ flag })) ? hidden : shown).add(webText(title));

  // A sentence or a name that is also in something they may read is no secret.
  const leaked = [...hidden].filter(
    (text) => !shown.has(text) && said.has(text),
  );
  const named = featuresSaidIn([...said].join("\n"))
    .filter((group) => !group.some((feature) => features.includes(feature)))
    .map(([feature]) => `the word for ${feature}`);
  return [...leaked, ...named];
}

/** A passage whole, and each name in it. */
function textsOf({ words, devices }: Passage, help: Help): readonly string[] {
  const texts = words.map((word) => {
    switch (word.kind) {
      case "keys":
        return "";
      case "name":
        return webText(
          nameOn(help.names.get(word.key)!, devices[0]!, word.args),
        );
      default:
        return webText(word.text);
    }
  });
  return [
    texts.join(""),
    ...texts.filter((_, i) => words[i]!.kind === "name"),
  ].filter((text) => text !== "");
}

/** Everything a site says: each passage whole and each name in it, every address, and every other string and
 * every word of the crossword. */
function saidBy(site: Site): ReadonlySet<string> {
  const said = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === "string") said.add(value);
    if (typeof value !== "object" || value === null) return;
    if (isWords(value))
      said.add(
        value.map((word) => (word.kind === "keys" ? "" : word.text)).join(""),
      );
    for (const [field, inner] of Object.entries(value)) {
      said.add(field);
      walk(inner);
    }
  };
  walk(site);
  walk(addressesOf(site).map((address) => address.split("/").at(-1)));
  const { entries, letters } = site.crossword;
  for (const { squares } of entries)
    said.add(squares.map((square) => letters[square]).join(""));
  return said;
}

const isWords = (value: object): value is SiteWords =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (one: unknown) => typeof one === "object" && one !== null && "kind" in one,
  );

/** Nobody's features, each feature alone, and all of them. */
export const EVERYBODY: readonly (readonly Feature[])[] = [
  [],
  ...FEATURES.map((feature) => [feature]),
  FEATURES,
];
