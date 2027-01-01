// In-memory feature flags for tests: every flag off until a test turns one on for a user.
import type { Feature } from "@crossy/protocol";
import type { FeatureFlags } from "./feature-flags";

export interface FakeFeatureFlags extends FeatureFlags {
  turnOn(feature: Feature, userId: string): void;
  turnOff(feature: Feature, userId: string): void;
  /** Turn `deluxe` on or off for a user, or with null have nobody answer. */
  setDeluxe(userId: string, on: boolean | null): void;
  /** Turn `stage-slop-endings` on or off for a user. */
  setStagesEndings(userId: string, on: boolean): void;
}

export function createFakeFeatureFlags(): FakeFeatureFlags {
  const byUser = new Map<string, Set<Feature>>();
  const deluxe = new Map<string, boolean | null>();
  const staging = new Set<string>();
  return {
    turnOn(feature, userId) {
      const features = byUser.get(userId) ?? new Set<Feature>();
      byUser.set(userId, features.add(feature));
    },
    turnOff: (feature, userId) => void byUser.get(userId)?.delete(feature),
    setDeluxe: (userId, on) => void deluxe.set(userId, on),
    setStagesEndings: (userId, on) =>
      void (on ? staging.add(userId) : staging.delete(userId)),
    stagesEndings: (userId) => Promise.resolve(staging.has(userId)),
    on: (userId) => Promise.resolve([...(byUser.get(userId) ?? [])]),
    deluxe: (userId) =>
      Promise.resolve(deluxe.has(userId) ? deluxe.get(userId)! : false),
  };
}
