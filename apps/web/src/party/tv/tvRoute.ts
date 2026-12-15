// Which pages are the TV. In production the TV has its own origin, `tv.crossy.party`, so the seat
// token it keeps sits in storage the main app never shares (PROTOCOL.md §12b): on that host the app
// is the TV and nothing else. `/tv` is the same screen on any host, for development and the
// end-to-end suite. Only `/tv` itself: `/tv/{code}` is the invite host's static page for a scanned
// code and is never the TV. Pure.

/** The TV's path on any host. */
export const TV_PATH = "/tv";

export function isTvLocation(hostname: string, pathname: string): boolean {
  // A host whose first label is `tv` and that has more labels: tv.crossy.party, tv.localhost.
  const dot = hostname.indexOf(".");
  if (dot > 0 && hostname.slice(0, dot) === "tv") return true;
  return pathname === TV_PATH || pathname === `${TV_PATH}/`;
}
