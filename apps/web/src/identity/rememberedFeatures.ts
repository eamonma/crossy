// The features an account had the last time `GET /me` answered in this browser, so a page can show
// what they turn on from its first paint. The next answer replaces them, and an answer of none takes
// them out. A feature only offers something: the API decides again on every call.
import { readFeatures } from "@crossy/protocol";
import type { Feature } from "@crossy/protocol";

export type FeatureStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

const keyOf = (userId: string): string => `crossy:features:${userId}`;

export function rememberedFeatures(
  storage: FeatureStorage | null,
  userId: string,
): readonly Feature[] {
  try {
    return readFeatures(JSON.parse(storage?.getItem(keyOf(userId)) ?? "[]"));
  } catch {
    return [];
  }
}

export function rememberFeatures(
  storage: FeatureStorage | null,
  userId: string,
  features: readonly Feature[],
): void {
  try {
    if (features.length === 0) storage?.removeItem(keyOf(userId));
    else storage?.setItem(keyOf(userId), JSON.stringify(features));
  } catch {
    // This page has the answer. The next one waits for its own.
  }
}
