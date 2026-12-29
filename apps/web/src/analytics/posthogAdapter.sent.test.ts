// What really leaves the page: the adapter over posthog-js itself, as installed, in a browser made of
// just enough for it to run. The library adds properties of its own to every event, and an update can add
// more, so this reads the events and not the options we pass. Nothing touches the network.
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { CaptureResult } from "posthog-js";

const events: CaptureResult[] = [];

beforeAll(async () => {
  const location = new URL("https://crossy.party/game/77");
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  const nothing = (): void => undefined;
  const element = {
    addEventListener: nothing,
    removeEventListener: nothing,
    setAttribute: nothing,
    appendChild: nothing,
  };
  const browser = {
    location,
    navigator: {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      vendor: "Google Inc.",
      language: "en-CA",
      onLine: true,
    },
    document: {
      ...element,
      URL: location.href,
      location,
      title: "Crossy",
      cookie: "",
      referrer: "",
      readyState: "complete",
      visibilityState: "visible",
      documentElement: element,
      head: element,
      body: element,
      createElement: () => ({ ...element }),
      getElementsByTagName: () => [],
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    localStorage: storage,
    sessionStorage: storage,
    fetch: () => Promise.resolve(new Response("{}")),
  };
  const window = {
    ...element,
    ...browser,
    screen: { width: 1440, height: 900 },
    innerWidth: 1440,
    innerHeight: 900,
    history: { pushState: nothing, replaceState: nothing },
  };
  for (const [name, value] of Object.entries({ ...browser, window }))
    vi.stubGlobal(name, value);

  // The library looks for a browser as it loads.
  vi.resetModules();
  const { createPosthogAnalytics } = await import("./posthogAdapter");
  const { default: posthog } = await import("posthog-js");
  const analytics = createPosthogAnalytics({ token: "phc_test" });
  posthog.on("eventCaptured", (event) => void events.push(event));
  analytics.capture("app_opened");
  analytics.identify("user-1", { isAnonymous: false });
  // The library's own first pageview comes a moment later.
  await vi.waitFor(() => expect(events).toHaveLength(3));
});
afterAll(() => vi.unstubAllGlobals());

it("no event says what time zone somebody is in, or how far their clock is from UTC", () => {
  expect(events.map(({ event }) => event).sort()).toEqual([
    "$identify",
    "$pageview",
    "app_opened",
  ]);
  for (const event of events) {
    // The library has run, and has added what it knows of the browser.
    expect(event.properties["$browser"]).toBe("Chrome");
    expect(JSON.stringify(event)).not.toMatch(
      /time_?zone|utc_?offset|geoip|latitude|longitude/i,
    );
    expect(JSON.stringify(event)).not.toContain(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
  }
});
