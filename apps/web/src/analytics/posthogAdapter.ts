// The PostHog Analytics adapter: the only module in the repo that imports posthog-js
// (dependency-cruiser enforces the containment). The rest of the app depends on the
// Analytics port (types.ts), so the vendor stays swappable (the Identity port pattern,
// DESIGN.md section 8).
//
// INV-6 shapes the init. Session replay records the DOM and the board converges on the
// solution, so recording stays disabled, permanently. Autocapture and pageviews stay on:
// they lift interaction shape, not content, and the grid renders under ph-no-capture
// (CrosswordGrid.tsx) so nothing beneath it ever rides an event (ANALYTICS.md).
import posthog from "posthog-js";
import type { PostHog } from "posthog-js";
import type { Analytics, AnalyticsEvent, AnalyticsProperties } from "./types";

export interface PosthogAnalyticsDeps {
  token: string;
  /** The ingestion host from config; absent lets posthog-js pick its cloud default. */
  host?: string;
  /** Injectable for tests so the suite never initializes the real SDK or touches the network. */
  client?: PostHog;
}

/**
 * Analytics is best-effort by definition: no vendor fault (a blocked script, a broken
 * transport, an SDK bug) may ever surface into gameplay code, so every vendor call is
 * swallowed whole. Losing an analytics event is the accepted failure mode.
 */
function swallow(fn: () => void): void {
  try {
    fn();
  } catch {
    // Intentionally silent: see above.
  }
}

/** Addresses that hold what may not be sent, and how each may be: a Studio puzzle's id (INV-S11), and
 * the token of a crew's link or a waiting room's, which lets whoever has it join. A token may also stand
 * percent-encoded inside another address, as where to come back to after signing in. */
const SECRET_ADDRESSES: readonly (readonly [RegExp, string])[] = [
  [/\/studio\/[^/?#\s"]+/g, "/studio"],
  [/(\/|%2F)(crew|slop)(?:\/|%2F)[^/?#&\s"%]+/gi, "$1$2"],
];

/**
 * An event as it may be sent (ANALYTICS.md, "The Studio", "Crews" and "Slop"). Every event carries the page's
 * address and where it came from, and a heatmap is keyed by one, so names are read as values are.
 */
export function withoutSecretAddresses<T>(event: T): T {
  if (typeof event === "string")
    return SECRET_ADDRESSES.reduce(
      (text: string, [address, sent]) => text.replace(address, sent),
      event,
    ) as T;
  if (Array.isArray(event)) return event.map(withoutSecretAddresses) as T;
  if (event === null || Object.getPrototypeOf(event) !== Object.prototype)
    return event;
  return Object.fromEntries(
    Object.entries(event as object).map(([key, value]) => [
      withoutSecretAddresses(key),
      withoutSecretAddresses(value),
    ]),
  ) as T;
}

export function createPosthogAnalytics(deps: PosthogAnalyticsDeps): Analytics {
  const client = deps.client ?? posthog;
  swallow(() =>
    client.init(deps.token, {
      ...(deps.host !== undefined ? { api_host: deps.host } : {}),
      defaults: "2026-05-30",
      // INV-6: replay would record the grid DOM, which converges on the solution.
      disable_session_recording: true,
      autocapture: true,
      // A press is recorded, and never the words on what was pressed or in its attributes: a button can be
      // a crew's name, a friend's, or a puzzle's title (the privacy page promises this).
      mask_all_text: true,
      mask_all_element_attributes: true,
      // The SPA routes by pushState (App.tsx), so pageviews ride history changes.
      capture_pageview: "history_change",
      before_send: withoutSecretAddresses,
      // The library puts the name of the browser's time zone on every event, which names a place, and its
      // clock's offset. The privacy page says that we never ask where anybody is.
      property_denylist: ["$timezone", "$timezone_offset"],
      // Features come from GET /me, never from here. PostHog's own flag request is not an event, so
      // before_send does not see it, and it carries the first address a person arrived at.
      advanced_disable_feature_flags: true,
    }),
  );
  return {
    capture(event: AnalyticsEvent, properties?: AnalyticsProperties): void {
      swallow(() => client.capture(event, properties));
    },
    identify(userId: string, traits?: AnalyticsProperties): void {
      swallow(() => client.identify(userId, traits));
    },
    reset(): void {
      swallow(() => client.reset());
    },
  };
}
