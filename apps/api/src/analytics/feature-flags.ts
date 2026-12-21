// The feature flags port and its PostHog adapter (ANALYTICS.md, "Feature flags"). It sits beside the
// analytics port because this directory is where posthog-node may be imported; nothing else here is
// shared, and the two hold separate clients.
//
// A flag is off unless PostHog says it is on. Slow, down, no such flag and no POSTHOG_TOKEN all read
// as off, and `on` never rejects, so `GET /me` can await it: at worst it waits ANSWER_WAIT_MS, and
// after one such wait nobody waits again for PAUSE_MS.
//
// PostHog evaluates the flag. That needs the project token alone, the POSTHOG_TOKEN the analytics
// adapter already reads. Evaluating here instead (posthog-node's local evaluation) would need a
// second secret, a key that can read the project's flag definitions.
import { PostHog } from "posthog-node";
import { FEATURES } from "@crossy/protocol";
import type { Feature } from "@crossy/protocol";
import type { PosthogConfig } from "./analytics";

/** How long a caller waits for PostHog before the flags read as off. */
export const ANSWER_WAIT_MS = 500;
/** How long an answer is kept for one user: the longest a dashboard change takes to reach them. */
export const ANSWER_LIFETIME_MS = 60_000;
/** How long PostHog is left alone after it gives no answer. Every flag not in the cache is off. */
export const PAUSE_MS = 15_000;
/** How long the request itself runs. Past the wait, a late answer still fills the cache. */
const REQUEST_TIMEOUT_MS = 2_000;
/** Above this many kept answers, a new one first drops the expired ones to bound memory. */
const SWEEP_THRESHOLD = 10_000;

/** The port the service consumes. */
export interface FeatureFlags {
  /** The features on for this user. Never rejects; empty when in doubt. */
  on(userId: string): Promise<readonly Feature[]>;
}

/** The slice of the posthog-node client the adapter uses. Tests inject a fake of this shape. */
export interface FeatureFlagsClient {
  getAllFlags(
    userId: string,
    options: { flagKeys: string[] },
  ): Promise<Record<string, string | boolean>>;
}

/** Every flag off. The path when POSTHOG_TOKEN is unset; the SDK is never constructed. */
export function createNoopFeatureFlags(): FeatureFlags {
  return { on: () => Promise.resolve([]) };
}

/** The live adapter. `createClient` is injectable for tests; the default builds the SDK client. */
export function createPosthogFeatureFlags(
  config: PosthogConfig,
  createClient: (config: PosthogConfig) => FeatureFlagsClient = ({
    token,
    host,
  }) =>
    new PostHog(token, {
      host,
      featureFlagsRequestTimeoutMs: REQUEST_TIMEOUT_MS,
      featureFlagsRequestMaxRetries: 0,
    }),
): FeatureFlags {
  const client = createClient(config);
  const answers = new Map<
    string,
    { features: readonly Feature[]; until: number }
  >();
  const asking = new Map<string, Promise<readonly Feature[] | null>>();
  let pausedUntil = 0;
  let answering = true;

  /** One request to PostHog, its answer kept. Null when there is no answer; never rejects. */
  async function request(userId: string): Promise<readonly Feature[] | null> {
    let flags: Record<string, string | boolean>;
    try {
      // getAllFlags, not evaluateFlags().isEnabled(): that one captures a $feature_flag_called
      // event, which ANALYTICS.md does not list.
      flags = await client.getAllFlags(userId, { flagKeys: [...FEATURES] });
    } catch {
      return null;
    }
    // The SDK reports a failed request as no flags at all, the same as a project without them. A
    // flag that exists and is off for this user comes back as false.
    if (FEATURES.every((feature) => flags[feature] === undefined)) return null;
    const features = FEATURES.filter((feature) => flags[feature] === true);
    const now = Date.now();
    if (answers.size > SWEEP_THRESHOLD) {
      for (const [key, answer] of answers) {
        if (now >= answer.until) answers.delete(key);
      }
    }
    answers.set(userId, { features, until: now + ANSWER_LIFETIME_MS });
    pausedUntil = 0;
    answering = true;
    return features;
  }

  /** Ask about a user, joining a request already under way for them. */
  function ask(userId: string): Promise<readonly Feature[] | null> {
    const standing = asking.get(userId);
    if (standing !== undefined) return standing;
    const asked = request(userId).finally(() => asking.delete(userId));
    asking.set(userId, asked);
    return asked;
  }

  return {
    async on(userId) {
      const kept = answers.get(userId);
      if (kept !== undefined && Date.now() < kept.until) return kept.features;
      if (Date.now() < pausedUntil) return [];
      const features = await atMost(ANSWER_WAIT_MS, ask(userId));
      if (features !== null) return features;
      pausedUntil = Date.now() + PAUSE_MS;
      // One line per outage, and never the user id.
      if (answering) {
        answering = false;
        console.warn(
          `feature flags: no answer from PostHog for ${FEATURES.join(", ")}; off until it answers`,
        );
      }
      return [];
    },
  };
}

/** `work`'s result, or null once `ms` have passed. `work` runs on. */
async function atMost<T>(ms: number, work: Promise<T>): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
