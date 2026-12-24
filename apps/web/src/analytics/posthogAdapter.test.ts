// The PostHog adapter suite. posthog-js is never initialized for real and the network is
// never touched: a fake client is injected through deps.client, so these tests pin the
// adapter's contract (token and host pass-through, replay off, autocapture and pageviews
// on, best-effort calls) without a vendor or a socket.
import { describe, expect, it, vi } from "vitest";
import {
  createPosthogAnalytics,
  withoutSecretAddresses,
} from "./posthogAdapter";
import type { PosthogAnalyticsDeps } from "./posthogAdapter";

type FakeClient = {
  init: ReturnType<typeof vi.fn>;
  capture: ReturnType<typeof vi.fn>;
  identify: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
};

function makeClient(over: Partial<FakeClient> = {}): FakeClient {
  return {
    init: vi.fn(),
    capture: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    ...over,
  };
}

function asDep(
  client: FakeClient,
): NonNullable<PosthogAnalyticsDeps["client"]> {
  return client as unknown as NonNullable<PosthogAnalyticsDeps["client"]>;
}

describe("posthog analytics adapter", () => {
  it("passes the token and host through to init", () => {
    const client = makeClient();
    createPosthogAnalytics({
      token: "phc_test",
      host: "https://ph.example",
      client: asDep(client),
    });
    expect(client.init).toHaveBeenCalledTimes(1);
    const [token, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(token).toBe("phc_test");
    expect(config["api_host"]).toBe("https://ph.example");
    expect(config["defaults"]).toBe("2026-05-30");
  });

  it("omits api_host when the config has no host, so the vendor default applies", () => {
    const client = makeClient();
    createPosthogAnalytics({ token: "phc_test", client: asDep(client) });
    const [, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect("api_host" in config).toBe(false);
  });

  it("INV-6: session replay is disabled at init; the board DOM converges on the solution", () => {
    const client = makeClient();
    createPosthogAnalytics({ token: "phc_test", client: asDep(client) });
    const [, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(config["disable_session_recording"]).toBe(true);
  });

  it("INV-S11: an event never carries a Studio puzzle's address", () => {
    const client = makeClient();
    createPosthogAnalytics({ token: "phc_test", client: asDep(client) });
    const [, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(config["before_send"]).toBe(withoutSecretAddresses);
    const at = new Date(0);
    const event = {
      event: "$pageview",
      timestamp: at,
      properties: {
        $current_url: "https://crossy.party/studio/5f0c?api=x",
        $prev_pageview_pathname: "/studio/5f0c",
        $referrer: "https://crossy.party/game/77",
        nested: [{ href: "/studio/5f0c/x" }, null, 4],
      },
    };
    expect(withoutSecretAddresses(event)).toEqual({
      event: "$pageview",
      timestamp: at,
      properties: {
        $current_url: "https://crossy.party/studio?api=x",
        $prev_pageview_pathname: "/studio",
        $referrer: "https://crossy.party/game/77",
        nested: [{ href: "/studio/x" }, null, 4],
      },
    });
    expect(withoutSecretAddresses(null)).toBeNull();
  });

  it.each([
    ["a crew's", "crew", "crews/77"],
    ["a waiting room's", "slop", "slop"],
  ])(
    "never sends %s link: the token goes from every address an event holds",
    (_, link, open) => {
      const token = "Zk3_9-abcdefghijklmnop";
      const event = {
        event: "$pageview",
        properties: {
          $current_url: `https://crossy.party/${link}/${token}?api=x#top`,
          $pathname: `/${link}/${token}`,
          $prev_pageview_pathname: `/${link}/${token}/`,
          $referrer: `https://crossy.party/${link}/${token}`,
          $elements_chain: `a:href="https://crossy.party/${link}/${token}"nth-child="1"`,
          // A heatmap keys what it saw by the page it was on.
          $heatmap_data: {
            [`https://crossy.party/${link}/${token}`]: [{ x: 1 }],
          },
          back: `https://id.example/authorize?redirect_to=https%3A%2F%2Fcrossy.party%2F${link}%2F${token}&scope=x`,
          app: `crossy://${link}/${token}`,
          page: `https://crossy.party/${open}`,
        },
        $set_once: {
          $initial_current_url: `https://crossy.party/${link}/${token}`,
        },
      };
      const sent = withoutSecretAddresses(event);
      expect(JSON.stringify(sent)).not.toContain(token);
      expect(sent.properties.$current_url).toBe(
        `https://crossy.party/${link}?api=x#top`,
      );
      expect(sent.properties.$heatmap_data).toEqual({
        [`https://crossy.party/${link}`]: [{ x: 1 }],
      });
      expect(sent.properties.back).toBe(
        `https://id.example/authorize?redirect_to=https%3A%2F%2Fcrossy.party%2F${link}&scope=x`,
      );
      // A crew's own page is not a secret, and nor is where a puzzle is asked for.
      expect(sent.properties.page).toBe(`https://crossy.party/${open}`);
    },
  );

  it("asks PostHog for no flags: that request carries a person's first address past before_send", () => {
    const client = makeClient();
    createPosthogAnalytics({ token: "phc_test", client: asDep(client) });
    const [, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(config["advanced_disable_feature_flags"]).toBe(true);
  });

  it("keeps autocapture on and pageviews riding history changes (SPA routing)", () => {
    const client = makeClient();
    createPosthogAnalytics({ token: "phc_test", client: asDep(client) });
    const [, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(config["autocapture"]).toBe(true);
    expect(config["capture_pageview"]).toBe("history_change");
  });

  it("records that something was pressed, and never the words on it or in its attributes", () => {
    const client = makeClient();
    createPosthogAnalytics({ token: "phc_test", client: asDep(client) });
    const [, config] = client.init.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(config["mask_all_text"]).toBe(true);
    expect(config["mask_all_element_attributes"]).toBe(true);
  });

  it("forwards capture, identify, and reset to the vendor", () => {
    const client = makeClient();
    const analytics = createPosthogAnalytics({
      token: "phc_test",
      client: asDep(client),
    });
    analytics.capture("signed_in", { isAnonymous: false });
    analytics.identify("user-1", { isAnonymous: true });
    analytics.reset();
    expect(client.capture).toHaveBeenCalledWith("signed_in", {
      isAnonymous: false,
    });
    expect(client.identify).toHaveBeenCalledWith("user-1", {
      isAnonymous: true,
    });
    expect(client.reset).toHaveBeenCalledTimes(1);
  });

  it("capture and identify never throw when the vendor faults (analytics is best-effort)", () => {
    const boom = (): never => {
      throw new Error("vendor fault");
    };
    const client = makeClient({
      init: vi.fn(boom),
      capture: vi.fn(boom),
      identify: vi.fn(boom),
      reset: vi.fn(boom),
    });
    const analytics = createPosthogAnalytics({
      token: "phc_test",
      client: asDep(client),
    });
    expect(() => {
      analytics.capture("app_opened");
      analytics.identify("user-1");
      analytics.reset();
    }).not.toThrow();
  });
});
