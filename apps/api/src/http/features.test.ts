// The route guard (PROTOCOL.md section 12, "Features"): a caller without the feature cannot tell a
// gated route from one that does not exist. Driven over a small app with the identity set by hand,
// so no database is needed; api.test.ts covers `/me` over the real one.
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createFakeFeatureFlags } from "../analytics/fake-feature-flags";
import type { FeatureFlags } from "../analytics/feature-flags";
import type { ApiEnv } from "../context";
import { featuresOf, requireFeature } from "./features";

const account = {
  userId: "owner",
  isAnonymous: false,
  displayName: null,
  avatarUrl: null,
};
const guest = { ...account, userId: "guest", isAnonymous: true };

function appFor(
  identity: typeof account,
  featureFlags: FeatureFlags | undefined,
): Hono<ApiEnv> {
  const deps = featureFlags === undefined ? {} : { featureFlags };
  const gated = new Hono<ApiEnv>();
  gated.use("*", async (c, next) => {
    c.set("identity", identity);
    await next();
  });
  gated.use("*", requireFeature(deps, "studio"));
  gated.get("/", (c) => c.json({ ok: true }));
  const app = new Hono<ApiEnv>();
  app.route("/gated", gated);
  return app;
}

/** Everything a caller can see of a response. */
async function seen(res: Response) {
  return {
    status: res.status,
    headers: [...res.headers],
    body: await res.text(),
  };
}

describe("requireFeature", () => {
  it("lets a caller with the feature through", async () => {
    const flags = createFakeFeatureFlags();
    flags.turnOn("studio", "owner");
    const res = await appFor(account, flags).request("/gated");
    expect(res.status).toBe(200);
  });

  it("answers a caller without it exactly as an unknown route", async () => {
    const app = appFor(account, createFakeFeatureFlags());
    const gated = await seen(await app.request("/gated"));
    expect(gated.status).toBe(404);
    expect(gated).toEqual(await seen(await app.request("/no-such-route")));
  });

  it("refuses everyone when no flags are wired", async () => {
    const res = await appFor(account, undefined).request("/gated");
    expect(res.status).toBe(404);
  });

  it("refuses a guest even when the flag names them", async () => {
    const flags = createFakeFeatureFlags();
    flags.turnOn("studio", "guest");
    const res = await appFor(guest, flags).request("/gated");
    expect(res.status).toBe(404);
  });
});

describe("featuresOf", () => {
  it("never asks about a guest", async () => {
    const asked: string[] = [];
    const featureFlags: FeatureFlags = {
      on(userId) {
        asked.push(userId);
        return Promise.resolve(["studio"]);
      },
      stagesEndings: () => Promise.resolve(false),
      deluxe: () => Promise.resolve(null),
    };
    expect(await featuresOf({ featureFlags }, guest)).toEqual([]);
    expect(asked).toEqual([]);
    expect(await featuresOf({ featureFlags }, account)).toEqual(["studio"]);
  });
});
