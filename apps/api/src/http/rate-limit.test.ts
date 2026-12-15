// Rate limiter tests (http/rate-limit.ts). The fixed-window counter and the Hono middleware wrapper
// are proven with an injected clock, so no test waits on a real timer. The wiring onto the join and
// code-resolution routes is exercised where those routes live; here the limiter is tested in
// isolation, which is where its window arithmetic and the 429 envelope belong.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import type { ApiEnv } from "../context";
import {
  clientIp,
  clientIpKey,
  createRateLimiter,
  ipLimitKey,
  rateLimit,
} from "./rate-limit";

describe("createRateLimiter (fixed window)", () => {
  it("allows up to `limit` per window, then refuses with the seconds until reset", () => {
    const t = 0;
    const limiter = createRateLimiter({
      limit: 2,
      windowMs: 1000,
      now: () => t,
    });
    expect(limiter.check("k")).toEqual({ ok: true });
    expect(limiter.check("k")).toEqual({ ok: true });
    // Third within the window is refused; the window opened at t=0 and lasts 1000ms.
    expect(limiter.check("k")).toEqual({ ok: false, retryAfterSec: 1 });
  });

  it("resets once the window elapses", () => {
    let t = 0;
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 1000,
      now: () => t,
    });
    expect(limiter.check("k").ok).toBe(true);
    expect(limiter.check("k").ok).toBe(false);
    t = 1000; // window boundary reached
    expect(limiter.check("k").ok).toBe(true);
  });

  it("keys independently, so one caller's flood does not limit another", () => {
    const t = 0;
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 1000,
      now: () => t,
    });
    expect(limiter.check("a").ok).toBe(true);
    expect(limiter.check("a").ok).toBe(false);
    expect(limiter.check("b").ok).toBe(true); // a's exhausted window does not touch b
  });
});

describe("createRateLimiter peek (a budget read without spending it)", () => {
  it("reports an exhausted window without counting, so a refused-only budget can gate every request", () => {
    let t = 0;
    const limiter = createRateLimiter({
      limit: 2,
      windowMs: 1000,
      now: () => t,
    });
    expect(limiter.peek("k")).toEqual({ ok: true });
    expect(limiter.peek("k")).toEqual({ ok: true });
    expect(limiter.check("k").ok).toBe(true);
    expect(limiter.peek("k")).toEqual({ ok: true });
    expect(limiter.check("k").ok).toBe(true);
    expect(limiter.peek("k")).toEqual({ ok: false, retryAfterSec: 1 });
    t = 1000;
    expect(limiter.peek("k")).toEqual({ ok: true });
  });
});

describe("rateLimit middleware (429 + Retry-After envelope)", () => {
  it("passes the first `limit` requests, then returns RATE_LIMITED with Retry-After", async () => {
    let t = 0;
    const app = new Hono<ApiEnv>();
    const limiter = createRateLimiter({
      limit: 2,
      windowMs: 1000,
      now: () => t,
    });
    app.get(
      "/x",
      rateLimit(limiter, () => "k"),
      (c) => c.text("ok"),
    );

    expect((await app.request("/x")).status).toBe(200);
    expect((await app.request("/x")).status).toBe(200);
    const limited = await app.request("/x");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("1");
    expect(await limited.json()).toEqual({
      error: "RATE_LIMITED",
      message: "too many requests; slow down",
    });

    t = 1000; // next window
    expect((await app.request("/x")).status).toBe(200);
  });
});

// The client IP is Railway's `X-Real-IP` (the TCP peer as the Railway edge saw it), and only when
// that peer is a Cloudflare edge does `CF-Connecting-IP` name the client. Every other header is
// whatever the caller chose to send, so it never keys a limit.
async function ipFor(headers: Record<string, string>): Promise<string> {
  const app = new Hono<ApiEnv>();
  app.get("/ip", (c) => c.text(clientIp(c)));
  return (await app.request("/ip", { headers })).text();
}

describe("clientIp (X-Real-IP, CF-Connecting-IP only behind a Cloudflare edge)", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses X-Real-IP when there is no other header", async () => {
    expect(await ipFor({ "x-real-ip": "198.51.100.4" })).toBe("198.51.100.4");
  });

  it("ignores a forged CF-Connecting-IP when X-Real-IP is not a Cloudflare edge", async () => {
    expect(
      await ipFor({
        "x-real-ip": "198.51.100.4",
        "cf-connecting-ip": "9.9.9.9",
      }),
    ).toBe("198.51.100.4");
  });

  it("ignores a forged X-Forwarded-For, with or without X-Real-IP", async () => {
    expect(
      await ipFor({
        "x-real-ip": "198.51.100.4",
        "x-forwarded-for": "1.1.1.1, 2.2.2.2",
      }),
    ).toBe("198.51.100.4");
    expect(await ipFor({ "x-forwarded-for": "1.1.1.1" })).toBe("unknown");
  });

  it("uses CF-Connecting-IP when X-Real-IP is a Cloudflare edge", async () => {
    expect(
      await ipFor({
        "x-real-ip": "172.70.1.2",
        "cf-connecting-ip": "203.0.113.9",
      }),
    ).toBe("203.0.113.9");
    expect(
      await ipFor({
        "x-real-ip": "2606:4700:10::ac43:1",
        "cf-connecting-ip": "203.0.113.9",
      }),
    ).toBe("203.0.113.9");
  });

  it("keeps the Cloudflare edge when CF-Connecting-IP is missing or invalid", async () => {
    expect(await ipFor({ "x-real-ip": "172.70.1.2" })).toBe("172.70.1.2");
    expect(
      await ipFor({ "x-real-ip": "172.70.1.2", "cf-connecting-ip": "nope" }),
    ).toBe("172.70.1.2");
  });

  it("checks the IPv4 range boundaries (104.16.0.0/13 is 104.16.0.0 to 104.23.255.255)", async () => {
    const via = (realIp: string): Promise<string> =>
      ipFor({ "x-real-ip": realIp, "cf-connecting-ip": "203.0.113.9" });
    expect(await via("104.16.0.0")).toBe("203.0.113.9");
    expect(await via("104.23.255.255")).toBe("203.0.113.9");
    expect(await via("104.15.255.255")).toBe("104.15.255.255");
    expect(await via("104.24.0.0")).toBe("203.0.113.9"); // 104.24.0.0/14 is its own range
    expect(await via("104.28.0.0")).toBe("104.28.0.0");
    expect(await via("173.245.48.0")).toBe("203.0.113.9");
    expect(await via("173.245.63.255")).toBe("203.0.113.9");
    expect(await via("173.245.64.0")).toBe("173.245.64.0");
  });

  it("checks the IPv6 range boundaries (2a06:98c0::/29 is 2a06:98c0:: to 2a06:98c7:ffff:...)", async () => {
    const via = (realIp: string): Promise<string> =>
      ipFor({ "x-real-ip": realIp, "cf-connecting-ip": "203.0.113.9" });
    expect(await via("2a06:98c0::")).toBe("203.0.113.9");
    expect(await via("2a06:98c7:ffff:ffff:ffff:ffff:ffff:ffff")).toBe(
      "203.0.113.9",
    );
    // Outside the range, the edge itself is the client, folded to its /64.
    expect(await via("2a06:98c8::1")).toBe("2a06:98c8:0:0::/64");
    expect(await via("2a06:98bf:ffff:ffff::1")).toBe(
      "2a06:98bf:ffff:ffff::/64",
    );
  });

  it("folds an IPv6 client to its /64, whatever its spelling, and keeps IPv4 whole", async () => {
    expect(await ipFor({ "x-real-ip": "2001:db8:1:2:3:4:5:6" })).toBe(
      "2001:db8:1:2::/64",
    );
    expect(await ipFor({ "x-real-ip": "2001:DB8:1:2::ffff" })).toBe(
      "2001:db8:1:2::/64",
    );
    expect(await ipFor({ "x-real-ip": "2001:0db8:0001:0002:0:0:0:1" })).toBe(
      "2001:db8:1:2::/64",
    );
    expect(await ipFor({ "x-real-ip": "::1" })).toBe("0:0:0:0::/64");
    expect(
      await ipFor({
        "x-real-ip": "172.70.1.2",
        "cf-connecting-ip": "2001:db8:aa:bb:cc::1",
      }),
    ).toBe("2001:db8:aa:bb::/64");
    // An IPv4-mapped IPv6 address is the IPv4 client, not one shared ::ffff /64.
    expect(await ipFor({ "x-real-ip": "::ffff:198.51.100.4" })).toBe(
      "198.51.100.4",
    );
  });

  it("falls back to 'unknown' for a missing or invalid X-Real-IP", async () => {
    expect(await ipFor({})).toBe("unknown");
    for (const bad of [
      "",
      "not-an-ip",
      "1.2.3",
      "256.1.1.1",
      "1.2.3.4, 5.6.7.8",
      "fe80::1%eth0",
      "2001:db8::g",
    ]) {
      expect(await ipFor({ "x-real-ip": bad })).toBe("unknown");
    }
  });

  it("warns once per process when it falls back to 'unknown'", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fresh = await import("./rate-limit");
    const app = new Hono<ApiEnv>();
    app.get("/ip", (c) => c.text(fresh.clientIp(c)));
    await app.request("/ip");
    await app.request("/ip", { headers: { "x-real-ip": "garbage" } });
    await app.request("/ip", { headers: { "x-real-ip": "198.51.100.4" } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/x-real-ip/i);
  });
});

describe("ipLimitKey: an IPv6 address is keyed by its /64 (PROTOCOL.md section 12b rate limits)", () => {
  it("keys every address in one /64 alike, whatever its spelling", () => {
    const key = ipLimitKey("2001:db8:1:2::1");
    expect(ipLimitKey("2001:db8:1:2:ffff:ffff:ffff:ffff")).toBe(key);
    expect(ipLimitKey("2001:0DB8:0001:0002:0:0:0:9")).toBe(key);
    expect(ipLimitKey("[2001:db8:1:2::7]")).toBe(key);
    expect(ipLimitKey("2001:db8:1:2::7%eth0")).toBe(key);
  });

  it("keys a neighbouring /64 apart", () => {
    expect(ipLimitKey("2001:db8:1:3::1")).not.toBe(
      ipLimitKey("2001:db8:1:2::1"),
    );
    expect(ipLimitKey("::1")).not.toBe(ipLimitKey("2001:db8:1:2::1"));
  });

  it("keys an IPv4 address, plain or IPv4-mapped, by the whole address", () => {
    expect(ipLimitKey("203.0.113.7")).toBe("203.0.113.7");
    expect(ipLimitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipLimitKey("203.0.113.8")).not.toBe(ipLimitKey("203.0.113.7"));
  });

  it("leaves anything it cannot parse as it is, so it still keys apart", () => {
    expect(ipLimitKey("unknown")).toBe("unknown");
    expect(ipLimitKey("1:2:3")).toBe("1:2:3");
    expect(ipLimitKey("1::2::3")).toBe("1::2::3");
  });

  it("clientIpKey reads the edge's client IP and keys it", async () => {
    const app = new Hono<ApiEnv>();
    app.get("/ip", (c) => c.text(clientIpKey(c)));
    const a = await app.request("/ip", {
      headers: { "cf-connecting-ip": "2001:db8:1:2::1" },
    });
    const b = await app.request("/ip", {
      headers: { "cf-connecting-ip": "2001:db8:1:2:abcd::9" },
    });
    expect(await a.text()).toBe(await b.text());
  });
});

describe("ipLimitKey: an IPv6 address is keyed by its /64 (PROTOCOL.md section 12b rate limits)", () => {
  it("keys every address in one /64 alike, whatever its spelling", () => {
    const key = ipLimitKey("2001:db8:1:2::1");
    expect(ipLimitKey("2001:db8:1:2:ffff:ffff:ffff:ffff")).toBe(key);
    expect(ipLimitKey("2001:0DB8:0001:0002:0:0:0:9")).toBe(key);
    expect(ipLimitKey("[2001:db8:1:2::7]")).toBe(key);
    expect(ipLimitKey("2001:db8:1:2::7%eth0")).toBe(key);
  });

  it("keys a neighbouring /64 apart", () => {
    expect(ipLimitKey("2001:db8:1:3::1")).not.toBe(
      ipLimitKey("2001:db8:1:2::1"),
    );
    expect(ipLimitKey("::1")).not.toBe(ipLimitKey("2001:db8:1:2::1"));
  });

  it("keys an IPv4 address, plain or IPv4-mapped, by the whole address", () => {
    expect(ipLimitKey("203.0.113.7")).toBe("203.0.113.7");
    expect(ipLimitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipLimitKey("203.0.113.8")).not.toBe(ipLimitKey("203.0.113.7"));
  });

  it("leaves anything it cannot parse as it is, so it still keys apart", () => {
    expect(ipLimitKey("unknown")).toBe("unknown");
    expect(ipLimitKey("1:2:3")).toBe("1:2:3");
    expect(ipLimitKey("1::2::3")).toBe("1::2::3");
  });

  it("clientIpKey reads the edge's client IP and keys it", async () => {
    const app = new Hono<ApiEnv>();
    app.get("/ip", (c) => c.text(clientIpKey(c)));
    const a = await app.request("/ip", {
      headers: { "cf-connecting-ip": "2001:db8:1:2::1" },
    });
    const b = await app.request("/ip", {
      headers: { "cf-connecting-ip": "2001:db8:1:2:abcd::9" },
    });
    expect(await a.text()).toBe(await b.text());
  });
});
