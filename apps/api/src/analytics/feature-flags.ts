// The feature flags port and its PostHog adapter (ANALYTICS.md, "Feature flags"). It sits beside the
// analytics port because this directory is where posthog-node may be imported; nothing else here is
// shared, and the two hold separate clients.
//
// A flag is off unless PostHog says it is on. Slow, down, no such flag and no POSTHOG_TOKEN all read
// as off, and `on` never rejects, so `GET /me` can await it: at worst it waits ANSWER_WAIT_MS, and
// after one such wait nobody waits again for PAUSE_MS.
//
// Two flags come in the same request and are no features, so no client is ever told of them. `deluxe` is a
// plan. For it "off" and "no answer" are two things, since a plan that was given holds through the second
// (plans/plan.ts). `stage-slop-endings` is off on both, as a feature is.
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

/** The flag that puts an account on Deluxe (PROTOCOL.md section 12f). */
const DELUXE = "deluxe";
/** The flag that has Slop stage an ending for each puzzle the person asks for (PROTOCOL.md section 12e). */
const STAGES_ENDINGS = "stage-slop-endings";
const KEYS: readonly string[] = [...FEATURES, DELUXE, STAGES_ENDINGS];

/** The port the service consumes. */
export interface FeatureFlags {
  /** The features on for this user. Never rejects; empty when in doubt. */
  on(userId: string): Promise<readonly Feature[]>;
  /** Whether `deluxe` is on for this user, or null when PostHog did not say. Never rejects. */
  deluxe(userId: string): Promise<boolean | null>;
  /** Whether `stage-slop-endings` is on for this user. Never rejects; false when in doubt. */
  stagesEndings(userId: string): Promise<boolean>;
}

/** What the adapter asks PostHog. Tests inject a fake of this shape. */
export interface FeatureFlagsClient {
  /** Null for no answer. `partial`: PostHog could not work every flag out, so one may be missing or wrong. */
  ask(
    userId: string,
    keys: readonly string[],
  ): Promise<{
    readonly flags: Readonly<Record<string, string | boolean>>;
    readonly partial: boolean;
  } | null>;
}

/**
 * The SDK, asked for the whole of an answer. `getAllFlags` keeps back that an answer was partial, and
 * `evaluateFlags().isEnabled()` captures a $feature_flag_called event, which ANALYTICS.md does not list.
 */
class SdkClient extends PostHog implements FeatureFlagsClient {
  async ask(userId: string, keys: readonly string[]) {
    const answer = await this.getFeatureFlagDetailsStateless(
      userId,
      {},
      {},
      {},
      undefined,
      [...keys],
    );
    return answer === undefined
      ? null
      : {
          flags: answer.featureFlags,
          partial: answer.errorsWhileComputingFlags === true,
        };
  }
}

/** Every flag off. The path when POSTHOG_TOKEN is unset; the SDK is never constructed. */
export function createNoopFeatureFlags(): FeatureFlags {
  return {
    on: () => Promise.resolve([]),
    deluxe: () => Promise.resolve(null),
    stagesEndings: () => Promise.resolve(false),
  };
}

interface Answer {
  readonly features: readonly Feature[];
  readonly deluxe: boolean | null;
  readonly stagesEndings: boolean;
}

/** The live adapter. `createClient` is injectable for tests; the default builds the SDK client. */
export function createPosthogFeatureFlags(
  config: PosthogConfig,
  createClient: (config: PosthogConfig) => FeatureFlagsClient = ({
    token,
    host,
  }) =>
    new SdkClient(token, {
      host,
      featureFlagsRequestTimeoutMs: REQUEST_TIMEOUT_MS,
      featureFlagsRequestMaxRetries: 0,
    }),
): FeatureFlags {
  const client = createClient(config);
  const answers = new Map<string, Answer & { until: number }>();
  const asking = new Map<string, Promise<Answer | null>>();
  let pausedUntil = 0;
  let answering = true;

  /** One request to PostHog, its answer kept. Null when there is no answer; never rejects. */
  async function request(userId: string): Promise<Answer | null> {
    let asked: Awaited<ReturnType<FeatureFlagsClient["ask"]>>;
    try {
      asked = await client.ask(userId, KEYS);
    } catch {
      return null;
    }
    if (asked === null) return null;
    const { flags, partial } = asked;
    // A project with none of the flags is one that has not been set up. A flag that exists and is off for
    // this user comes back as false.
    if (KEYS.every((key) => flags[key] === undefined)) return null;
    const answer: Answer = {
      features: FEATURES.filter((feature) => flags[feature] === true),
      // One that was deleted or switched off in PostHog is not there at all, and is off.
      deluxe: flags[DELUXE] === true ? true : partial ? null : false,
      stagesEndings: flags[STAGES_ENDINGS] === true,
    };
    const now = Date.now();
    if (answers.size > SWEEP_THRESHOLD) {
      for (const [key, answer] of answers) {
        if (now >= answer.until) answers.delete(key);
      }
    }
    answers.set(userId, { ...answer, until: now + ANSWER_LIFETIME_MS });
    pausedUntil = 0;
    answering = true;
    return answer;
  }

  /** Ask about a user, joining a request already under way for them. */
  function ask(userId: string): Promise<Answer | null> {
    const standing = asking.get(userId);
    if (standing !== undefined) return standing;
    const asked = request(userId).finally(() => asking.delete(userId));
    asking.set(userId, asked);
    return asked;
  }

  /** What is known of a user now, or null. Waits ANSWER_WAIT_MS at most. */
  async function known(userId: string): Promise<Answer | null> {
    const kept = answers.get(userId);
    if (kept !== undefined && Date.now() < kept.until) return kept;
    if (Date.now() < pausedUntil) return null;
    const answer = await atMost(ANSWER_WAIT_MS, ask(userId));
    if (answer !== null) return answer;
    pausedUntil = Date.now() + PAUSE_MS;
    // One line per outage, and never the user id.
    if (answering) {
      answering = false;
      console.warn(
        `feature flags: no answer from PostHog for ${FEATURES.join(", ")}; off until it answers`,
      );
    }
    return null;
  }

  return {
    on: async (userId) => (await known(userId))?.features ?? [],
    deluxe: async (userId) => (await known(userId))?.deluxe ?? null,
    stagesEndings: async (userId) =>
      (await known(userId))?.stagesEndings ?? false,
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
