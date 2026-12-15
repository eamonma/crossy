// One Crosstopher on a screen at a time (brand.md): a milestone glance, a finish wake (live or in
// the replay) and the header's join blink each take the spotlight for their length, and one that
// comes while another plays is dropped, never queued. Small and dependency free: the room and the
// mark use it from the main bundle.

export interface Spotlight {
  /** Whether a moment of `ms` may play from `now` (ms on one steady clock); if so it holds it. */
  take(now: number, ms: number): boolean;
}

export function createSpotlight(): Spotlight {
  let until = -Infinity;
  return {
    take(now, ms) {
      if (now < until) return false;
      until = now + ms;
      return true;
    },
  };
}

/** The page's one. */
export const spotlight = createSpotlight();
