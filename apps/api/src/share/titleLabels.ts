// The API's map from a wire title key to its film-credit LABEL (design/post-game/TITLES.md;
// PROTOCOL.md §12). The wire (GET /games/{id}/analysis `titles`) carries only a lowercase-kebab key
// and an evidence number; the label is the name a surface paints for that key. The share card painted
// it in its credits until it said each person's personality instead (personalityNames.ts), so nothing
// in the API reads this map today. It is kept with the titles it words until they are retired.
//
// The words are the catalog's (`Copy.titles.*.label`, @crossy/copy/server): this map is wire keys
// onto accessors and holds no English. vectors/analysis/title-labels.json stays the authority:
// packages/copy/src/titleLabels.test.ts holds every catalog label equal to it, and
// titleLabels.test.ts here still pins this map to the vector, so a drift in either place fails.
// LABELS ONLY: the evidence line under a label is a client surface's, and the og variant compresses
// credits to titles only anyway (packages/share-card).
import { Copy } from "@crossy/copy/server";

/** The title labels, keyed by the wire's lowercase-kebab title key. */
export const TITLE_LABELS: Readonly<Record<string, string>> = {
  saboteur: Copy.titles.saboteur.label,
  "one-hit-wonder": Copy.titles.oneHitWonder.label,
  "ice-breaker": Copy.titles.iceBreaker.label,
  bullseye: Copy.titles.bullseye.label,
  headliner: Copy.titles.headliner.label,
  sprinter: Copy.titles.sprinter.label,
  meddler: Copy.titles.meddler.label,
  marathoner: Copy.titles.marathoner.label,
  "quick-starter": Copy.titles.quickStarter.label,
  closer: Copy.titles.closer.label,
  specialist: Copy.titles.specialist.label,
  "long-hauler": Copy.titles.longHauler.label,
  wanderer: Copy.titles.wanderer.label,
  scribbler: Copy.titles.scribbler.label,
  collector: Copy.titles.collector.label,
  workhorse: Copy.titles.workhorse.label,
};

/**
 * The label for a wire title key, or null for a key this build does not know (a newer server's
 * ladder). Object.hasOwn guards the lookup so a hostile key ("constructor") can never reach the
 * record's prototype, and the null return is the PROTOCOL.md §12 MUST-ignore rule: the card credits
 * the solver with no title line rather than inventing copy.
 */
export function titleLabelOf(key: string): string | null {
  return Object.hasOwn(TITLE_LABELS, key) ? TITLE_LABELS[key]! : null;
}
