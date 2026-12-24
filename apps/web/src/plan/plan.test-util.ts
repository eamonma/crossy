// What `GET /me/usage` answers, for the tests here.
import type { LimitUsage, Usage } from "@crossy/protocol";

export const USAGE = "GET /me/usage";
export const CLOSE = "DELETE /me/usage/card";

export const slopPuzzles = (over: Partial<LimitUsage> = {}): LimitUsage => ({
  name: "slopPuzzles",
  count: 5,
  hours: 24,
  left: 5,
  resetsAt: null,
  lastUsedAt: null,
  puzzles: [],
  ...over,
});

/** Deluxe with nothing used, unless told otherwise. */
export const deluxe = (
  limit: Partial<LimitUsage> = {},
  over: Partial<Usage> = {},
): Usage => ({
  plan: "deluxe",
  limits: [slopPuzzles(limit)],
  card: false,
  ...over,
});
export const free = (
  limit: Partial<LimitUsage> = {},
  over: Partial<Usage> = {},
): Usage => ({
  plan: "free",
  limits: [slopPuzzles({ count: 2, hours: 720, left: 2, ...limit })],
  card: false,
  ...over,
});
