// One Crosstopher on a screen at a time (brand.md), ranked: the finish wake (live or in the replay)
// over the milestone glance over the header's join blink. A finish that arrives while a glance or a
// blink is up cuts it short and plays in full; a glance or a blink that would land during a finish
// is dropped; between a glance and a blink the later one drops. Nothing is queued. Small and
// dependency free: the room and the mark use it from the main bundle.

export type MomentKind = "finish" | "milestone" | "join";

export interface Spotlight {
  /**
   * Whether a moment of `kind`, `ms` long, may play from `now` (ms on one steady clock); if so it
   * holds the spotlight. `cut` is called if a finish later cuts this moment short.
   */
  take(now: number, ms: number, kind: MomentKind, cut?: () => void): boolean;
}

export function createSpotlight(): Spotlight {
  let until = -Infinity;
  let holder: MomentKind | null = null;
  let cutHolder: (() => void) | undefined;
  return {
    take(now, ms, kind, cut) {
      const up = now < until;
      if (up && !(kind === "finish" && holder !== "finish")) return false;
      if (up) cutHolder?.();
      until = now + ms;
      holder = kind;
      cutHolder = cut;
      return true;
    },
  };
}

/** The page's one. */
export const spotlight = createSpotlight();
