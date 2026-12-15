// The client IP the session's seat limits key on (PROTOCOL.md §12b "Rate limits"). The same rule
// as the API's `clientIp` (apps/api/src/http/rate-limit.ts, tested in rate-limit.test.ts): Railway's
// X-Real-IP, CF-Connecting-IP only when that peer is a Cloudflare edge, X-Forwarded-For never.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientIpKey } from "./client-ip";

describe("clientIpKey (X-Real-IP, CF-Connecting-IP only behind a Cloudflare edge)", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses X-Real-IP when there is no other header", () => {
    expect(clientIpKey({ "x-real-ip": "198.51.100.4" })).toBe("198.51.100.4");
  });

  it("ignores a forged CF-Connecting-IP when X-Real-IP is not a Cloudflare edge", () => {
    expect(
      clientIpKey({
        "x-real-ip": "198.51.100.4",
        "cf-connecting-ip": "9.9.9.9",
      }),
    ).toBe("198.51.100.4");
    // With no X-Real-IP at all, a CF-Connecting-IP is still the caller's choice.
    expect(clientIpKey({ "cf-connecting-ip": "9.9.9.9" })).toBe("unknown");
  });

  it("ignores a forged X-Forwarded-For, with or without X-Real-IP", () => {
    expect(
      clientIpKey({
        "x-real-ip": "198.51.100.4",
        "x-forwarded-for": "1.1.1.1, 2.2.2.2",
      }),
    ).toBe("198.51.100.4");
    expect(clientIpKey({ "x-forwarded-for": "1.1.1.1" })).toBe("unknown");
    // Not even behind a Cloudflare edge.
    expect(
      clientIpKey({ "x-real-ip": "172.70.1.2", "x-forwarded-for": "1.1.1.1" }),
    ).toBe("172.70.1.2");
  });

  it("uses CF-Connecting-IP when X-Real-IP is a Cloudflare edge", () => {
    expect(
      clientIpKey({
        "x-real-ip": "172.70.1.2",
        "cf-connecting-ip": "203.0.113.9",
      }),
    ).toBe("203.0.113.9");
    expect(
      clientIpKey({
        "x-real-ip": "2606:4700:10::ac43:1",
        "cf-connecting-ip": "203.0.113.9",
      }),
    ).toBe("203.0.113.9");
  });

  it("keeps the Cloudflare edge when CF-Connecting-IP is missing or invalid", () => {
    expect(clientIpKey({ "x-real-ip": "172.70.1.2" })).toBe("172.70.1.2");
    expect(
      clientIpKey({ "x-real-ip": "172.70.1.2", "cf-connecting-ip": "nope" }),
    ).toBe("172.70.1.2");
  });

  it("checks the IPv4 range boundaries (104.16.0.0/13 is 104.16.0.0 to 104.23.255.255)", () => {
    const via = (realIp: string): string =>
      clientIpKey({ "x-real-ip": realIp, "cf-connecting-ip": "203.0.113.9" });
    expect(via("104.16.0.0")).toBe("203.0.113.9");
    expect(via("104.23.255.255")).toBe("203.0.113.9");
    expect(via("104.15.255.255")).toBe("104.15.255.255");
    expect(via("104.24.0.0")).toBe("203.0.113.9"); // 104.24.0.0/14 is its own range
    expect(via("104.28.0.0")).toBe("104.28.0.0");
    expect(via("173.245.48.0")).toBe("203.0.113.9");
    expect(via("173.245.63.255")).toBe("203.0.113.9");
    expect(via("173.245.64.0")).toBe("173.245.64.0");
  });

  it("checks the IPv6 range boundaries (2a06:98c0::/29 is 2a06:98c0:: to 2a06:98c7:ffff:...)", () => {
    const via = (realIp: string): string =>
      clientIpKey({ "x-real-ip": realIp, "cf-connecting-ip": "203.0.113.9" });
    expect(via("2a06:98c0::")).toBe("203.0.113.9");
    expect(via("2a06:98c7:ffff:ffff:ffff:ffff:ffff:ffff")).toBe("203.0.113.9");
    // Outside the range, the edge itself is the client, folded to its /64.
    expect(via("2a06:98c8::1")).toBe("2a06:98c8:0:0::/64");
    expect(via("2a06:98bf:ffff:ffff::1")).toBe("2a06:98bf:ffff:ffff::/64");
  });

  it("folds an IPv6 client to its /64, whatever its spelling, and keeps IPv4 whole", () => {
    expect(clientIpKey({ "x-real-ip": "2001:db8:1:2:3:4:5:6" })).toBe(
      "2001:db8:1:2::/64",
    );
    expect(clientIpKey({ "x-real-ip": "2001:DB8:1:2::ffff" })).toBe(
      "2001:db8:1:2::/64",
    );
    expect(clientIpKey({ "x-real-ip": "2001:0db8:0001:0002:0:0:0:1" })).toBe(
      "2001:db8:1:2::/64",
    );
    expect(clientIpKey({ "x-real-ip": "::1" })).toBe("0:0:0:0::/64");
    expect(
      clientIpKey({
        "x-real-ip": "172.70.1.2",
        "cf-connecting-ip": "2001:db8:aa:bb:cc::1",
      }),
    ).toBe("2001:db8:aa:bb::/64");
    // An IPv4-mapped IPv6 address is the IPv4 client, not one shared ::ffff /64.
    expect(clientIpKey({ "x-real-ip": "::ffff:198.51.100.4" })).toBe(
      "198.51.100.4",
    );
  });

  it("falls back to 'unknown' for a missing or invalid X-Real-IP", () => {
    expect(clientIpKey({})).toBe("unknown");
    for (const bad of [
      "",
      "not-an-ip",
      "1.2.3",
      "256.1.1.1",
      "1.2.3.4, 5.6.7.8",
      "fe80::1%eth0",
      "2001:db8::g",
      "[2001:db8::1]",
    ]) {
      expect(clientIpKey({ "x-real-ip": bad })).toBe("unknown");
    }
    // A repeated header is not one address.
    expect(clientIpKey({ "x-real-ip": ["198.51.100.4", "1.1.1.1"] })).toBe(
      "unknown",
    );
  });

  it("warns once per process when it falls back to 'unknown'", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fresh = await import("./client-ip");
    fresh.clientIpKey({});
    fresh.clientIpKey({ "x-real-ip": "garbage" });
    fresh.clientIpKey({ "x-real-ip": "198.51.100.4" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/x-real-ip/i);
  });
});
