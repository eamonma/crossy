// The features `GET /me` can name (PROTOCOL.md section 12, "Features"). A feature is a part of
// Crossy that is on for some accounts and off for the rest. The API decides which are on; a client
// only reads the answer. A name joins or leaves this list by a reviewed edit here and in PROTOCOL.md.

/** Every feature name. Each is also the key of its feature flag (ANALYTICS.md, "Feature flags"). */
export const FEATURES = [
  "studio",
  "crews",
  "slop",
  "slopmaking",
  "slopunlimited",
  "suggest-looks",
] as const;

export type Feature = (typeof FEATURES)[number];

/**
 * Read a `features` field. Unknown names are dropped, since a newer server may send one, and an
 * absent or malformed field is no features, since an older server omits it (section 14).
 */
export function readFeatures(value: unknown): readonly Feature[] {
  if (!Array.isArray(value)) return [];
  return FEATURES.filter((feature) => value.includes(feature));
}
