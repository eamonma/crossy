// The Marquee's order (design/post-game/ENDGAME.md 5.9, ruling 55): after the finish the room's
// titles stand as a credits row in the room's head, the rarest first, each playing its own moment.
// The reveal plays them rarest last, so the row is the playing order reversed; where one fits (a
// phone) the lead shows and `+N` opens the rest. Pure, and held to
// vectors/endgame/titles/marquee.json, which iOS and Android read too.

export interface MarqueeOrder {
  /** Indexes into the titles as sent, in the row's order. */
  readonly order: readonly number[];
  /** The one a phone shows; null with no titles. */
  readonly lead: number | null;
  /** How many stand behind the lead's `+N`. */
  readonly more: number;
}

export function marqueeOf(titles: readonly unknown[]): MarqueeOrder {
  const order = titles.map((_, i) => titles.length - 1 - i);
  return {
    order,
    lead: order[0] ?? null,
    more: Math.max(0, order.length - 1),
  };
}
