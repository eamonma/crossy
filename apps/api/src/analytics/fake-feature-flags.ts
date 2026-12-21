// In-memory feature flags for tests: every flag off until a test turns one on for a user.
import type { Feature } from "@crossy/protocol";
import type { FeatureFlags } from "./feature-flags";

export interface FakeFeatureFlags extends FeatureFlags {
  turnOn(feature: Feature, userId: string): void;
}

export function createFakeFeatureFlags(): FakeFeatureFlags {
  const byUser = new Map<string, Set<Feature>>();
  return {
    turnOn(feature, userId) {
      const features = byUser.get(userId) ?? new Set<Feature>();
      byUser.set(userId, features.add(feature));
    },
    on: (userId) => Promise.resolve([...(byUser.get(userId) ?? [])]),
  };
}
