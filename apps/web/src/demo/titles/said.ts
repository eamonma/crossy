// Prototype only (`?demo=titles`). What a finale card says, as strings, and how long it stands.
// The prototype's own words (the lines over a group of bows and over everyone at the end) sit
// here inline, marked as prototype; a shipping surface takes them from the copy catalog.
import type { FinaleCard } from "./credits";
import { standFor, wordsOn } from "./credits";
import { sayTitle } from "./say";

/** Prototype strings, not in the catalog. */
export const PROTO = {
  alsoHere: "Also in the room",
  everyone: "In the room",
  yourBow: "Your bow",
  bowing: "Taking a bow",
  credits: "Credits",
} as const;

export interface Said {
  /** A small line over the names: the prototype's own words, for a group. */
  readonly lead: string | null;
  readonly names: readonly string[];
  readonly name: string | null;
  readonly detail: string | null;
}

export function sayCard(
  card: FinaleCard,
  nameOf: (userId: string) => string,
): Said {
  const names = card.userIds.map(nameOf);
  const lead =
    card.kind === "bows"
      ? PROTO.alsoHere
      : card.kind === "company"
        ? PROTO.everyone
        : null;
  return {
    lead,
    names: card.kind === "room" ? [] : names,
    name: card.name === null ? null : sayTitle(card.name),
    detail: card.detail === null ? null : sayTitle(card.detail),
  };
}

/** The card's stand on the TV: its reading time for every word it shows. */
export function standOf(said: Said): number {
  return standFor(
    wordsOn({
      names: said.lead === null ? said.names : [said.lead, ...said.names],
      name: said.name,
      detail: said.detail,
    }),
  );
}
