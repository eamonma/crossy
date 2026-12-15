// Application-level rate limiting for the invite/join code paths. Cloudflare's edge rate-limiting
// rules (owner infra) apply only to hostnames Cloudflare proxies; today that is `crossy.ing` alone,
// while `rest.crossy.party` and the `*.up.railway.app` origins reach Railway directly, so for them
// this in-process limiter is the only one. It is a fixed-window counter kept in memory:
// single-writer, ~1 instance today (DESIGN.md §9), so a per-instance map is sufficient; a
// horizontally scaled api would move this to a shared store, which is why the store is created per
// limiter (one Map per call site) rather than a module global.
//
// The threat is flood and DB load, not brute force: the code space is 32^8 (~1.1e12) and the join
// paths are authenticated, so enumeration is already infeasible (PROTOCOL.md §12). Limits are
// therefore generous; they exist to cap abuse and the valid-vs-invalid oracle, not to gate normal
// use. The clock is injectable so the limiter is unit-tested without a real timer.
import { isIP } from "node:net";
import type { Context, MiddlewareHandler } from "hono";
import type { ApiEnv } from "../context";
import { isCloudflareEdge } from "./cloudflare-ips";
import { fail } from "./errors";

/** Above this many tracked keys, a new-window insert first drops expired buckets to bound memory. */
const SWEEP_THRESHOLD = 10_000;

/** The outcome of a rate-limit check: allowed, or refused with the seconds until the window resets. */
export type RateLimitResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly retryAfterSec: number };

export interface RateLimiter {
  /** Count one request against `key`; `ok:false` means the window is exhausted (do not serve). */
  check(key: string): RateLimitResult;
  /**
   * Read `key`'s window without counting: `ok:false` once `limit` requests have been counted in
   * it. For a budget that only some outcomes spend (failed seat authentications, PROTOCOL.md
   * section 12b), read before serving and `check` only when the outcome spends it.
   */
  peek(key: string): RateLimitResult;
}

/**
 * Create a fixed-window rate limiter. `limit` requests are allowed per `windowMs`; the window is
 * per key and starts on that key's first request in the window. `now` is injectable for tests
 * (defaults to `Date.now`). The bucket map is this limiter's own, so two call sites do not share
 * counters unless they share one limiter instance.
 */
export function createRateLimiter(opts: {
  readonly limit: number;
  readonly windowMs: number;
  readonly now?: () => number;
}): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const clock = opts.now ?? ((): number => Date.now());
  return {
    peek(key: string): RateLimitResult {
      const now = clock();
      const bucket = buckets.get(key);
      if (bucket === undefined || now >= bucket.resetAt) return { ok: true };
      if (bucket.count >= opts.limit) {
        return {
          ok: false,
          retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        };
      }
      return { ok: true };
    },
    check(key: string): RateLimitResult {
      const now = clock();
      let bucket = buckets.get(key);
      if (bucket === undefined || now >= bucket.resetAt) {
        if (buckets.size > SWEEP_THRESHOLD) {
          for (const [k, v] of buckets) {
            if (now >= v.resetAt) buckets.delete(k);
          }
        }
        bucket = { count: 0, resetAt: now + opts.windowMs };
        buckets.set(key, bucket);
      }
      if (bucket.count >= opts.limit) {
        return {
          ok: false,
          retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
        };
      }
      bucket.count += 1;
      return { ok: true };
    },
  };
}

/** A validated address: its family, its text for the range check, and its rate-limit key. */
interface ParsedIp {
  readonly family: 4 | 6;
  readonly addr: string;
  readonly key: string;
}

/** The eight 16-bit groups of a valid IPv6 address (`isIP(v) === 6`), `::` and dotted tail expanded. */
function ipv6Groups(v: string): number[] {
  const toGroups = (part: string): number[] => {
    if (part === "") return [];
    return part.split(":").flatMap((g) => {
      if (!g.includes(".")) return [parseInt(g, 16)];
      const [a, b, c, d] = g.split(".").map(Number) as [
        number,
        number,
        number,
        number,
      ];
      return [(a << 8) | b, (c << 8) | d];
    });
  };
  const gap = v.indexOf("::");
  if (gap === -1) return toGroups(v);
  const head = toGroups(v.slice(0, gap));
  const tail = toGroups(v.slice(gap + 2));
  return [
    ...head,
    ...new Array<number>(8 - head.length - tail.length).fill(0),
    ...tail,
  ];
}

/**
 * Parse a header value as one IP address, or `null`. IPv4 keys whole; IPv6 keys by its /64 (one
 * subscriber typically holds a whole /64, so a per-address key would let one client rotate through
 * 2^64 buckets). An IPv4-mapped IPv6 address is its IPv4 client. Zone ids (`%eth0`) are refused, as no
 * edge sends one.
 */
function parseIp(raw: string | undefined): ParsedIp | null {
  if (raw === undefined || raw.includes("%")) return null;
  const family = isIP(raw);
  if (family === 4) return { family: 4, addr: raw, key: raw };
  if (family !== 6) return null;
  const g = ipv6Groups(raw.toLowerCase());
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    const v4 = [g[6]! >> 8, g[6]! & 0xff, g[7]! >> 8, g[7]! & 0xff].join(".");
    return { family: 4, addr: v4, key: v4 };
  }
  const prefix = g
    .slice(0, 4)
    .map((x) => x.toString(16))
    .join(":");
  return { family: 6, addr: raw, key: `${prefix}::/64` };
}

let warnedUnknown = false;

/**
 * The client IP for per-IP limiting on the public code paths. Railway's edge sets `X-Real-IP` to the
 * TCP peer it saw, which a caller cannot forge. When that peer is a Cloudflare edge (a proxied
 * hostname, today `crossy.ing`), Cloudflare itself set `CF-Connecting-IP` to the real client, so that
 * is used if it parses. `X-Forwarded-For`, and `CF-Connecting-IP` from any other peer, are whatever
 * the caller chose and are never read. IPv6 keys by /64 (see `parseIp`).
 *
 * A request without a valid `X-Real-IP` (in-process tests, local dev, an odd proxy) shares the
 * `"unknown"` bucket, which only makes the limit stricter for that unattributed traffic, never looser
 * for a real client. The first such request logs a warning so a missing header is visible.
 */
export function clientIp(c: Context<ApiEnv>): string {
  const peer = parseIp(c.req.header("x-real-ip"));
  if (peer === null) {
    if (!warnedUnknown) {
      warnedUnknown = true;
      console.warn(
        "rate limit: no valid X-Real-IP on a request; unattributed requests share the 'unknown' bucket",
      );
    }
    return "unknown";
  }
  if (isCloudflareEdge(peer.addr, peer.family)) {
    const client = parseIp(c.req.header("cf-connecting-ip"));
    if (client !== null) return client.key;
  }
  return peer.key;
}

/**
 * The rate-limit key for a client IP (PROTOCOL.md section 12b): an IPv6 address is keyed by its
 * /64, since one host commonly holds a whole /64 and would otherwise have 2^64 keys of its own. An
 * IPv4 address, or an IPv4-mapped IPv6 one, is keyed by the whole address. Anything that does not
 * parse is its own key, as it was. Brackets and a zone id are ignored.
 */
export function ipLimitKey(ip: string): string {
  let addr = ip.trim();
  if (addr.startsWith("[") && addr.endsWith("]")) addr = addr.slice(1, -1);
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);
  if (!addr.includes(":")) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  if (mapped !== null) return mapped[1]!;
  const halves = addr.split("::");
  if (halves.length > 2) return ip;
  const groups = (part: string): string[] =>
    part === "" ? [] : part.split(":");
  const head = groups(halves[0]!);
  const tail = halves.length === 2 ? groups(halves[1]!) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return ip;
  const all = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (!all.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return ip;
  const prefix = all
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(":");
  return `${prefix}::/64`;
}

/** The client IP's rate-limit key: `clientIp`, IPv6 folded to its /64 (`ipLimitKey`). */
export function clientIpKey(c: Context<ApiEnv>): string {
  return ipLimitKey(clientIp(c));
}

/**
 * The rate-limit key for a client IP (PROTOCOL.md section 12b): an IPv6 address is keyed by its
 * /64, since one host commonly holds a whole /64 and would otherwise have 2^64 keys of its own. An
 * IPv4 address, or an IPv4-mapped IPv6 one, is keyed by the whole address. Anything that does not
 * parse is its own key, as it was. Brackets and a zone id are ignored.
 */
export function ipLimitKey(ip: string): string {
  let addr = ip.trim();
  if (addr.startsWith("[") && addr.endsWith("]")) addr = addr.slice(1, -1);
  const zone = addr.indexOf("%");
  if (zone !== -1) addr = addr.slice(0, zone);
  if (!addr.includes(":")) return ip;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  if (mapped !== null) return mapped[1]!;
  const halves = addr.split("::");
  if (halves.length > 2) return ip;
  const groups = (part: string): string[] =>
    part === "" ? [] : part.split(":");
  const head = groups(halves[0]!);
  const tail = halves.length === 2 ? groups(halves[1]!) : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return ip;
  const all = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (!all.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return ip;
  const prefix = all
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(":");
  return `${prefix}::/64`;
}

/** The client IP's rate-limit key: `clientIp`, IPv6 folded to its /64 (`ipLimitKey`). */
export function clientIpKey(c: Context<ApiEnv>): string {
  return ipLimitKey(clientIp(c));
}

/**
 * A Hono middleware that refuses a request with `429` + `Retry-After` (the JSON error envelope,
 * `RATE_LIMITED`) once `key(c)` has spent its window, and otherwise passes through. For the JSON
 * API routes (join by code); the HTML code paths (the invite host, the unfurl) call `limiter.check`
 * inline so they can answer with a plain-text 429 rather than the JSON envelope.
 */
export function rateLimit(
  limiter: RateLimiter,
  key: (c: Context<ApiEnv>) => string,
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const result = limiter.check(key(c));
    if (!result.ok) {
      c.header("retry-after", String(result.retryAfterSec));
      return fail(c, "RATE_LIMITED", "too many requests; slow down");
    }
    return next();
  };
}
