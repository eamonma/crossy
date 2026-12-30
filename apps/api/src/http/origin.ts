import { isIP } from "node:net";

/** A name that only means something on one machine or one network, where nothing stands in front to add TLS. */
const isInside = (hostname: string): boolean =>
  hostname === "localhost" ||
  isIP(hostname.replace(/^\[|\]$/g, "")) !== 0 ||
  /\.(local|localhost|internal|test)$/.test(hostname);

/**
 * The origin a page of ours is on, as whoever asked for it sees it. TLS ends in front of this service, so the request
 * that reaches it is always a plain one and its own origin says `http`. A page on `https` with a picture on `http` is a
 * page without its picture. A public name is only ever served over TLS.
 */
export function publicOrigin(requestUrl: string): string {
  const url = new URL(requestUrl);
  if (url.protocol === "http:" && !isInside(url.hostname)) {
    url.protocol = "https:";
    url.port = "";
  }
  return url.origin;
}
