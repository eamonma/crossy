// What is too much, and the least and the most of every number. The longest show staged so far has 73 events and
// 5 KB, so there is room for twice that and for props that are drawn with care.

export const LIMITS = {
  events: 160,
  props: 24,
  shapes: 12,
  /** Names in one event, lists in it counted through. */
  names: 120,
  /** Of the JSON of a show once it is read, which is ASCII. */
  bytes: 48 * 1024,
} as const;

/** What comes after `home`: everything goes back, and a tenth of a second when nothing moves. */
export const BACK_S = 0.8;
export const AFTER_S = 0.9;
/** A show is 15 seconds at the most, and everybody waits for it. */
export const HOME = [1, 15 - AFTER_S] as const;
/** A change of the lights takes this long at the least, and the next may begin this long after. */
export const LIGHTS_S = { least: 0.2, apart: 0.4 } as const;
