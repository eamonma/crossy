// Where somebody who is signing in comes back to. A room's invite and the vendor's own answer are both
// called `code`, and the vendor's server writes over the first with the second. So an invite goes away under
// a name of its own and has its own name back once the vendor is done with the address.
const OURS = "code";
const AWAY = "invite";

function rename(address: string, from: string, to: string): string {
  const [rest = "", hash] = address.split("#", 2);
  const at = rest.indexOf("?");
  if (at === -1) return address;
  const params = new URLSearchParams(rest.slice(at));
  const value = params.get(from);
  // Written out again only when there is something to rename: that can respell the others.
  if (value === null) return address;
  const renamed = new URLSearchParams();
  for (const [key, one] of params) {
    if (key === from) renamed.append(to, one);
    else if (key !== to) renamed.append(key, one);
  }
  return `${rest.slice(0, at)}?${renamed}${hash === undefined ? "" : `#${hash}`}`;
}

/** The address to give the vendor, for the one the person is on. */
export const goingAway = (address: string): string =>
  rename(address, OURS, AWAY);

/** The address the person left, for the one the vendor sent them back to. A `code` still there is the
 * vendor's, from a sign-in that failed. */
export const comingBack = (address: string): string =>
  rename(address, AWAY, OURS);

/** What an address holds under `code`. The vendor takes its own away once it has made a session of it. */
export function codeOn(address: string): string | null {
  const [, query = ""] = address.split("?", 2);
  return new URLSearchParams(query).get(OURS);
}
