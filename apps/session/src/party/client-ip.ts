// The client IP the session's seat limits key on (PROTOCOL.md §12b "Rate limits").
//
// A twin of `clientIp` in apps/api/src/http/rate-limit.ts (apps cannot import each other): the
// same rule, the same keys, so an address spends one budget whichever service it reaches. Keep the
// two in step. The session's host reaches Railway directly, not through Cloudflare, so any
// `CF-Connecting-IP` or `X-Forwarded-For` on a request is whatever the caller chose.

import type { IncomingHttpHeaders } from "node:http";
import { isIP } from "node:net";
import { isCloudflareEdge } from "./cloudflare-ips";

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
 * 2^64 buckets). An IPv4-mapped IPv6 address is its IPv4 client. Zone ids (`%eth0`) are refused, as
 * no edge sends one. A repeated header (an array) is not one address.
 */
function parseIp(raw: string | string[] | undefined): ParsedIp | null {
  if (typeof raw !== "string" || raw.includes("%")) return null;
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
 * The client IP's limit key for a WebSocket upgrade. Railway's edge sets `X-Real-IP` to the TCP peer
 * it saw, which a caller cannot forge. When that peer is a Cloudflare edge, Cloudflare itself set
 * `CF-Connecting-IP` to the real client, so that is used if it parses. `X-Forwarded-For`, and
 * `CF-Connecting-IP` from any other peer, are whatever the caller chose and are never read. IPv6
 * keys by /64 (see `parseIp`).
 *
 * A request without a valid `X-Real-IP` (tests, local dev, an odd proxy) shares the `"unknown"`
 * bucket, which only makes the limit stricter for that unattributed traffic, never looser for a
 * real client. The first such request logs a warning so a missing header is visible.
 */
export function clientIpKey(headers: IncomingHttpHeaders): string {
  const peer = parseIp(headers["x-real-ip"]);
  if (peer === null) {
    if (!warnedUnknown) {
      warnedUnknown = true;
      console.warn(
        "seat limits: no valid X-Real-IP on an upgrade; unattributed requests share the 'unknown' bucket",
      );
    }
    return "unknown";
  }
  if (isCloudflareEdge(peer.addr, peer.family)) {
    const client = parseIp(headers["cf-connecting-ip"]);
    if (client !== null) return client.key;
  }
  return peer.key;
}
