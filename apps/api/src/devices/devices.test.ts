// The phones and browsers that are sent an account's notifications (PROTOCOL.md section 12d, "Notifications").
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BOOT_TIMEOUT_MS, HOUR, MINUTE, startHarness } from "../crews/testing";
import type { Harness, Person } from "../crews/testing";
import { browsersRegisteredLately, devicesOf, forgetDead } from "./repository";

let h: Harness;
beforeAll(async () => {
  h = await startHarness(() => ({ webPushEnabled: true }));
}, BOOT_TIMEOUT_MS);
afterAll(async () => {
  await h?.stop();
});

let phones = 0;
const phone = (): string => (phones += 1).toString(16).padStart(64, "0");
const register = (who: Person, token: string, environment = "production") =>
  h.ok(who, "POST", "/devices", { token, environment }, 204);
/** What Firebase gives an Android app: not hex. */
const android = (): string => `fJq3-${(phones += 1)}_Zz:kR2`;
const registerAndroid = (who: Person, token: string) =>
  h.ok(who, "POST", "/devices", { token, platform: "android" }, 204);
const forget = (token: string) =>
  h.ok(null, "POST", "/devices/forget", { token }, 204);

/** What a browser gives a page, at Apple's address. The keys are RFC 8291's own. */
const KEYS = {
  p256dh:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
};
const browser = (): string =>
  `https://web.push.apple.com/${(phones += 1)}?a=%2b`;
const registerBrowser = (who: Person, token: string) =>
  h.ok(who, "POST", "/devices", { token, platform: "web", keys: KEYS }, 204);
const tokensOf = async (who: Person): Promise<string[]> =>
  (await devicesOf(h.db, who.id)).map(({ token }) => token);

describe("a phone", () => {
  it("is registered to an account, with Apple's host for it, and once however often", async () => {
    const maya = await h.person("Maya");
    const [one, two] = [phone(), phone()];
    await register(maya, one, "sandbox");
    h.wait(MINUTE);
    await register(maya, two);
    h.wait(MINUTE);
    await register(maya, one);
    expect(await devicesOf(h.db, maya.id)).toEqual([
      { token: one, environment: "production" },
      { token: two, environment: "production" },
    ]);
  });

  it("belongs to one account: a second sign-in on it moves it", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const token = phone();
    await register(maya!, token);
    await register(theo!, token);
    expect(await devicesOf(h.db, maya!.id)).toEqual([]);
    expect(await devicesOf(h.db, theo!.id)).toHaveLength(1);
  });

  it("two registrations at one moment are one phone", async () => {
    const maya = await h.person("Maya");
    const token = phone();
    await Promise.all(Array.from({ length: 6 }, () => register(maya, token)));
    expect(await devicesOf(h.db, maya.id)).toHaveLength(1);
  });

  it("is one of ten: an account keeps its newest", async () => {
    const maya = await h.person("Maya");
    const all = Array.from({ length: 12 }, phone);
    for (const token of all) {
      h.wait(MINUTE);
      await register(maya, token);
    }
    const kept = (await devicesOf(h.db, maya.id)).map(({ token }) => token);
    expect(kept).toEqual(all.slice(2).reverse());
    expect(
      await h.rows("select 1 from device_tokens where user_id = $1", [maya.id]),
    ).toHaveLength(10);
  });

  it("goes quiet when it signs out, though it has no bearer left, and says the same for one nobody knows", async () => {
    const maya = await h.person("Maya");
    const token = phone();
    await register(maya, token);
    await forget(token);
    expect(await devicesOf(h.db, maya.id)).toEqual([]);
    await forget(token);
    await forget(phone());
  });

  it("goes with its account", async () => {
    const maya = await h.person("Maya");
    await register(maya, phone());
    await h.ok(maya, "DELETE", "/account");
    expect(
      await h.rows("select 1 from device_tokens where user_id = $1", [maya.id]),
    ).toEqual([]);
  });
});

describe("an Android phone", () => {
  it("is registered beside an iPhone, by the ID Firebase gives it", async () => {
    const maya = await h.person("Maya");
    const [one, two] = [android(), phone()];
    await registerAndroid(maya, one);
    h.wait(MINUTE);
    await register(maya, two);
    expect(await devicesOf(h.db, maya.id)).toEqual([
      { token: two, environment: "production" },
      { token: one, platform: "android" },
    ]);
    h.wait(MINUTE);
    await registerAndroid(maya, one);
    expect((await devicesOf(h.db, maya.id)).map((d) => d.token)).toEqual([
      one,
      two,
    ]);
  });

  it("belongs to one account: a second sign-in on it moves it", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const token = android();
    await registerAndroid(maya!, token);
    await registerAndroid(theo!, token);
    expect(await devicesOf(h.db, maya!.id)).toEqual([]);
    expect(await devicesOf(h.db, theo!.id)).toHaveLength(1);
  });

  it("two registrations at one moment are one phone", async () => {
    const maya = await h.person("Maya");
    const token = android();
    await Promise.all(
      Array.from({ length: 6 }, () => registerAndroid(maya, token)),
    );
    expect(await devicesOf(h.db, maya.id)).toHaveLength(1);
  });

  it("is one of ten with the iPhones: the oldest goes, whichever kind it is", async () => {
    const maya = await h.person("Maya");
    const all: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      h.wait(MINUTE);
      const token = i % 2 === 0 ? phone() : android();
      await (i % 2 === 0 ? register : registerAndroid)(maya, token);
      all.push(token);
    }
    const kept = (await devicesOf(h.db, maya.id)).map(({ token }) => token);
    expect(kept).toEqual(all.slice(2).reverse());
    const rows = await h.rows(
      `select 1 from device_tokens where user_id = $1
       union all select 1 from android_devices where user_id = $1`,
      [maya.id],
    );
    expect(rows).toHaveLength(10);
  });

  it("goes quiet when it signs out, and with its account", async () => {
    const maya = await h.person("Maya");
    const token = android();
    await registerAndroid(maya, token);
    await forget(token);
    expect(await devicesOf(h.db, maya.id)).toEqual([]);
    await registerAndroid(maya, token);
    await h.ok(maya, "DELETE", "/account");
    expect(
      await h.rows("select 1 from android_devices where user_id = $1", [
        maya.id,
      ]),
    ).toEqual([]);
  });
});

describe("a browser", () => {
  it("is registered after the phones, with what a message is sealed with, and once however often", async () => {
    const maya = await h.person("Maya");
    const [web, iphone] = [browser(), phone()];
    await register(maya, iphone);
    h.wait(MINUTE);
    for (let i = 0; i < 3; i += 1) await registerBrowser(maya, web);
    expect(await devicesOf(h.db, maya.id)).toEqual([
      { token: iphone, environment: "production" },
      { token: web, platform: "web", keys: KEYS },
    ]);
  });

  it("is kept with the keys it gave last", async () => {
    const maya = await h.person("Maya");
    const token = browser();
    await registerBrowser(maya, token);
    const auth = "AAAAAAAAAAAAAAAAAAAAAA";
    const body = { token, platform: "web", keys: { ...KEYS, auth } };
    await h.ok(maya, "POST", "/devices", body, 204);
    expect(await devicesOf(h.db, maya.id)).toEqual([body]);
  });

  it("belongs to one account: a second sign-in in it moves it", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const token = browser();
    await registerBrowser(maya!, token);
    await registerBrowser(theo!, token);
    expect(await tokensOf(maya!)).toEqual([]);
    expect(await tokensOf(theo!)).toEqual([token]);
  });

  it("two registrations at one moment are one browser", async () => {
    const maya = await h.person("Maya");
    const token = browser();
    await Promise.all(
      Array.from({ length: 6 }, () => registerBrowser(maya, token)),
    );
    expect(await tokensOf(maya)).toEqual([token]);
  });

  it("is one of ten of its own, and pushes out no phone", async () => {
    const maya = await h.person("Maya");
    const mine = Array.from({ length: 10 }, (_, i) =>
      i % 2 === 0 ? phone() : android(),
    );
    for (const [i, token] of mine.entries()) {
      h.wait(MINUTE);
      await (i % 2 === 0 ? register : registerAndroid)(maya, token);
    }
    const webs = Array.from({ length: 12 }, browser);
    for (const token of webs) {
      h.wait(MINUTE);
      await registerBrowser(maya, token);
    }
    expect(await tokensOf(maya)).toEqual([
      ...mine.reverse(),
      ...webs.slice(2).reverse(),
    ]);
    expect(
      await h.rows("select 1 from web_push_subscriptions where user_id = $1", [
        maya.id,
      ]),
    ).toHaveLength(10);
  });

  it("goes quiet when it signs out, and with its account", async () => {
    const maya = await h.person("Maya");
    const token = `${browser()}&b=`.padEnd(2048, "a");
    await registerBrowser(maya, token);
    await forget(token);
    expect(await tokensOf(maya)).toEqual([]);
    await registerBrowser(maya, token);
    await h.ok(maya, "DELETE", "/account");
    expect(
      await h.rows("select 1 from web_push_subscriptions where user_id = $1", [
        maya.id,
      ]),
    ).toEqual([]);
  });

  it("is never forgotten in its first ten minutes, whatever its maker says of it", async () => {
    const maya = await h.person("Maya");
    const [old, iphone] = [browser(), phone()];
    await registerBrowser(maya, old);
    h.wait(9 * MINUTE);
    const young = browser();
    await registerBrowser(maya, young);
    await register(maya, iphone);
    h.wait(MINUTE);
    const all = [old, young, iphone];
    const now = new Date(h.clock.now);
    expect(await browsersRegisteredLately(h.db, all, now)).toEqual([young]);
    await forgetDead(h.db, all, now);
    expect(await tokensOf(maya)).toEqual([young]);
    await forgetDead(h.db, all, h.wait(9 * MINUTE));
    expect(await tokensOf(maya)).toEqual([]);
  });

  it("is refused where they are off, as a kind nobody knows is, and can still be forgotten there", async () => {
    const maya = await h.person("Maya");
    const off = h.makeApp();
    const token = browser();
    const post = (path: string, body: object) =>
      off.request(path, {
        method: "POST",
        headers: {
          authorization: `Bearer ${maya.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const web = { token, platform: "web", keys: KEYS };
    const refused = await post("/devices", web);
    expect(refused.status).toBe(400);
    const palm = await post("/devices", { token, platform: "palm" });
    expect(await refused.json()).toEqual(await palm.json());
    expect(await tokensOf(maya)).toEqual([]);
    await registerBrowser(maya, token);
    expect((await post("/devices/forget", { token })).status).toBe(204);
    expect(await tokensOf(maya)).toEqual([]);
  });
});

describe("GET /me", () => {
  it("says whether a phone of theirs is told, and a browser is none", async () => {
    const [maya, theo] = await h.people("Maya", "Theo");
    const told = async (who: Person) =>
      (await h.ok<{ phoneNotified: boolean }>(who, "GET", "/me")).phoneNotified;
    expect(await told(maya!)).toBe(false);
    await registerBrowser(maya!, browser());
    expect(await told(maya!)).toBe(false);
    for (const [who, token, add] of [
      [maya!, phone(), register],
      [theo!, android(), registerAndroid],
    ] as const) {
      await add(who, token);
      expect(await told(who)).toBe(true);
      await forget(token);
      expect(await told(who)).toBe(false);
    }
    expect(await told(await h.person("Guest", "guest"))).toBe(false);
  });
});

describe("what is refused", () => {
  it("is a guest, who is in no crew, and somebody signed out", async () => {
    const guest = await h.person("Guest", "guest");
    const body = { token: phone(), environment: "production" };
    const refused = await h.call(guest, "POST", "/devices", body);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({
      error: "FULL_ACCOUNT_REQUIRED",
    });
    expect((await h.call(null, "POST", "/devices", body)).status).toBe(401);
  });

  it("is a token or a host that is none, without saying it back", async () => {
    const maya = await h.person("Maya");
    for (const body of [
      {},
      { token: "../../x", environment: "production" },
      { token: phone(), environment: "staging" },
      { token: "a b", platform: "android" },
      { token: "fJq3", platform: "palm" },
      { token: "https://crossy.example/fJq3", platform: "web", keys: KEYS },
      { token: "https://web.push.apple.com/fJq3", platform: "web" },
    ]) {
      const res = await h.call(maya, "POST", "/devices", body);
      expect(res.status).toBe(400);
      const text = await res.text();
      expect(text).toContain("VALIDATION");
      expect(text).not.toMatch(/0{10}|\.\.|a b|fJq3/);
    }
    const res = await h.call(null, "POST", "/devices/forget", { token: 7 });
    expect(res.status).toBe(400);
  });

  it("is more than thirty registrations an hour", async () => {
    const maya = await h.person("Maya");
    const token = phone();
    for (let i = 0; i < 30; i += 1) await register(maya, token);
    const body = { token, environment: "production" };
    const res = await h.call(maya, "POST", "/devices", body);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    h.wait(HOUR);
    await register(maya, token);
  });

  it("is more than sixty a minute told to forget, from one address", async () => {
    h.wait(MINUTE);
    const from = { "x-real-ip": "203.0.113.9" };
    const tell = () =>
      h.call(null, "POST", "/devices/forget", { token: phone() }, from);
    for (let i = 0; i < 60; i += 1) expect((await tell()).status).toBe(204);
    expect((await tell()).status).toBe(429);
  });

  it("is kept by nobody on the way: no-store", async () => {
    const res = await h.call(null, "POST", "/devices/forget", {
      token: phone(),
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
