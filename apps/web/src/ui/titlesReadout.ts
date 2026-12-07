// The Titles section's pure core: the pinned award ladder's words and the wire-to-card
// resolution, kept out of AnalysisPanel.tsx so it is testable under the node vitest environment
// (vite.config.ts pins environment: "node", include src/**/*.test.ts), the same split
// analysisReadout.ts and completionAttribution.ts already keep.
//
// The wire carries only the key and the evidence (PROTOCOL §12). The words are the catalog's
// (copy/titles.yaml): each rung's label, held equal to vectors/analysis/title-labels.json, and a
// detail line, a whole message that takes the evidence as its argument per that rung's semantics
// (a count, a whole-seconds duration as clock digits, or none). titleWords is the one map from a
// rung to its messages; the Titles panel and the share card both read it through titleCopyOf.
//
// Forward compatibility (PROTOCOL §12): the ladder grows server-first, so a client MUST
// ignore an unknown key. titleCards drops any award whose key has no copy here, which is
// exactly how an older build renders a newer server: fewer cards, never a crash.
import { Copy } from "@crossy/copy/web";
import type { TitleKey } from "@crossy/engine";
import { BURST_WINDOW_MS, TITLE_LADDER } from "@crossy/engine";
import type { Roster } from "./mosaicReveal";
import type { WireTitle } from "./completionAttribution";
import type { LegendMember } from "./analysisReadout";
import { colorOf, formatMSS, nameOf } from "./analysisReadout";

/** The words for one ladder rung: the card's caps label and its evidence line. `detail`
 * is total over the wire's `number | null`: a rung whose evidence is a number formats it
 * (and returns null if the number is unexpectedly missing, dropping the line rather than
 * printing "null"); a rung whose evidence is none returns its fixed line. */
export interface TitleCopy {
  readonly label: string;
  readonly detail: (evidence: number | null) => string | null;
}

/** Lift a message over the wire's nullable evidence: null in, null out (the line is
 * dropped), so a numeric rung can never render a missing number. */
function withEvidence(format: (n: number) => string) {
  return (evidence: number | null): string | null =>
    evidence === null ? null : format(evidence);
}

/** A count rung: the evidence is the message's plural count. */
function byCount(message: (args: { count: number }) => string) {
  return withEvidence((count) => message({ count }));
}

/** A whole-seconds rung: the evidence reaches the message as clock digits (formatMSS, the
 * same formatter the header and the playhead use). */
function byTime(message: (args: { time: string }) => string) {
  return withEvidence((seconds) => message({ time: formatMSS(seconds) }));
}

/** The burst window in whole seconds, derived from the shared engine constant so the
 * sprinter's line can never drift from the number the stat was counted over. */
const BURST_WINDOW_SECONDS = Math.floor(BURST_WINDOW_MS / 1000);

/**
 * The one map from a ladder rung and its evidence to the catalog's messages (TITLES.md ladder
 * table; 16 rungs since the D29 fast-follow added the marathoner). Exhaustive over TitleKey, so a
 * ladder edit that adds a key is a compile error here until the rung has words.
 */
export function titleWords(key: TitleKey): TitleCopy {
  const T = Copy.titles;
  switch (key) {
    case "saboteur":
      return { label: T.saboteur.label, detail: byCount(T.saboteur.detail) };
    case "one-hit-wonder":
      return {
        label: T.oneHitWonder.label,
        detail: () => T.oneHitWonder.detail,
      };
    case "ice-breaker":
      return { label: T.iceBreaker.label, detail: byTime(T.iceBreaker.detail) };
    case "bullseye":
      return { label: T.bullseye.label, detail: byCount(T.bullseye.detail) };
    case "headliner":
      return { label: T.headliner.label, detail: byCount(T.headliner.detail) };
    case "sprinter":
      return {
        label: T.sprinter.label,
        detail: withEvidence((count) =>
          T.sprinter.detail({ count, seconds: BURST_WINDOW_SECONDS }),
        ),
      };
    case "meddler":
      return { label: T.meddler.label, detail: byCount(T.meddler.detail) };
    case "marathoner":
      // Evidence is the room's sittingCount, gated >= 2 (TITLES.md ladder); two sittings is
      // its own message so the two-sitting card reads "both".
      return {
        label: T.marathoner.label,
        detail: withEvidence((count) =>
          count === 2
            ? T.marathoner.detailBoth
            : T.marathoner.detail({ count }),
        ),
      };
    case "quick-starter":
      return {
        label: T.quickStarter.label,
        detail: byCount(T.quickStarter.detail),
      };
    case "closer":
      return { label: T.closer.label, detail: byCount(T.closer.detail) };
    case "specialist":
      return {
        label: T.specialist.label,
        detail: byCount(T.specialist.detail),
      };
    case "long-hauler":
      return { label: T.longHauler.label, detail: byTime(T.longHauler.detail) };
    case "wanderer":
      return { label: T.wanderer.label, detail: () => T.wanderer.detail };
    case "scribbler":
      return { label: T.scribbler.label, detail: byCount(T.scribbler.detail) };
    case "collector":
      return { label: T.collector.label, detail: byCount(T.collector.detail) };
    case "workhorse":
      return { label: T.workhorse.label, detail: byCount(T.workhorse.detail) };
  }
}

/** Every rung's words, keyed by the wire key: the ladder through titleWords. */
export const TITLE_COPY = Object.fromEntries(
  TITLE_LADDER.map((rung) => [rung.key, titleWords(rung.key)]),
) as Record<TitleKey, TitleCopy>;

/** The copy for a wire key, or null for a key this build does not know (a newer server's
 * ladder; the caller drops the award, the MUST-ignore rule). Object.hasOwn guards the
 * lookup so a hostile key ("constructor") can never reach the record's prototype. */
export function titleCopyOf(key: string): TitleCopy | null {
  return Object.hasOwn(TITLE_COPY, key) ? TITLE_COPY[key as TitleKey] : null;
}

/** One Titles card, ready to render: the solver's identity (name resolved self as room.you,
 * color through the mosaic's roster, null for a departed member -> the neutral dot) and
 * the words (label + optional evidence line). */
export interface TitleCard {
  readonly userId: string;
  readonly name: string;
  readonly color: string | null;
  readonly label: string;
  readonly detail: string | null;
}

/**
 * Resolve the wire's titles into cards, in wire order (the server orders by ladder rank,
 * most memorable first; reordering client-side would fork the two platforms' surfaces).
 * An unknown key is skipped, never a crash and never a placeholder (PROTOCOL §12: a
 * client MUST ignore an unknown key; that is how the ladder grows without client
 * lockstep). Identity resolves through the same nameOf/colorOf the moment cards used, so
 * a titled solver wears exactly the legend's name and the mosaic's color. An empty array
 * yields no cards, and the panel renders no section (the solo rule; deliberate).
 */
export function titleCards(
  titles: readonly WireTitle[],
  members: readonly LegendMember[],
  selfId: string | null,
  roster: Roster,
): TitleCard[] {
  const cards: TitleCard[] = [];
  for (const award of titles) {
    const copy = titleCopyOf(award.title);
    if (copy === null) continue;
    cards.push({
      userId: award.userId,
      name: nameOf(members, award.userId, selfId),
      color: colorOf(roster, award.userId),
      label: copy.label,
      detail: copy.detail(award.evidence),
    });
  }
  return cards;
}
