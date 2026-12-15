// Cloudflare's published edge ranges, embedded as data so the session decides whether an upgrade
// request's TCP peer is a Cloudflare edge without a network call. Only then is `CF-Connecting-IP`
// trusted (see `clientIpKey` in client-ip.ts); from any other peer that header is whatever the
// caller sent.
//
// A twin of apps/api/src/http/cloudflare-ips.ts (apps cannot import each other): keep the two lists
// in step, and refresh both together.
//
// Fetched 2026-12-15 from https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6.
// Cloudflare changes these rarely and announces changes. To refresh, re-fetch both URLs and replace
// the two lists below verbatim:
//   curl -s https://www.cloudflare.com/ips-v4; echo; curl -s https://www.cloudflare.com/ips-v6
// A stale list fails safe: a new edge range is treated as the client itself, so the requests it
// proxies share that edge's bucket (stricter), never a caller-chosen one.
import { BlockList } from "node:net";

export const CLOUDFLARE_IPV4: readonly string[] = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];

export const CLOUDFLARE_IPV6: readonly string[] = [
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

const edges = new BlockList();
for (const cidr of CLOUDFLARE_IPV4) {
  const [net, bits] = cidr.split("/");
  edges.addSubnet(net!, Number(bits), "ipv4");
}
for (const cidr of CLOUDFLARE_IPV6) {
  const [net, bits] = cidr.split("/");
  edges.addSubnet(net!, Number(bits), "ipv6");
}

/** Whether `ip` (an already-validated address of the given family) is a Cloudflare edge. */
export function isCloudflareEdge(ip: string, family: 4 | 6): boolean {
  return edges.check(ip, family === 4 ? "ipv4" : "ipv6");
}
