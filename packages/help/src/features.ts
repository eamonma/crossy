// What gives a feature away: the word, or the few words, that Crossy calls it by. A new feature does not
// compile until it has one.
import type { Feature } from "@crossy/protocol";

const WORDS: Readonly<Record<Feature, string>> = {
  studio: "studio",
  crews: "crew",
  slop: "slop",
  slopmaking: "slop",
  slopunlimited: "slop",
  "suggest-looks": "describe a look",
};

/** The features whose word a text says, in groups: to be given the text, somebody needs one of each. */
export function featuresSaidIn(text: string): readonly (readonly Feature[])[] {
  const features = Object.entries(WORDS) as [Feature, string][];
  return [...new Set(Object.values(WORDS))]
    .filter((word) => new RegExp(`\\b${word}s?\\b`, "i").test(text))
    .map((word) =>
      features.flatMap(([feature, own]) => (own === word ? [feature] : [])),
    );
}
