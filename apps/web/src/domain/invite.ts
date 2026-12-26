// Invite/share resolution (ROADMAP Phase 4: retiring the two URL-param stopgaps). The API now
// returns the game `name` and `inviteCode` on GET /games/{id}, so the share popover and the game
// title no longer depend on the current URL carrying `?code=`/`?name=`. These pure helpers keep
// the transition expand/contract on the client: the API value is preferred, and the URL query
// param is a fallback so old invite links still work. Pure (no window, no fetch) so the fallback
// logic is unit-tested like the rest of the client's domain code.

/**
 * Resolve one invite field (the game name or invite code) with the API value preferred and the
 * URL query param as the fallback. An absent or empty API value falls through to the URL param
 * (itself possibly null), so a member opening a link works whether or not the server field is
 * present.
 */
export function resolveInviteField(
  apiValue: string | null | undefined,
  urlValue: string | null,
): string | null {
  if (typeof apiValue === "string" && apiValue !== "") return apiValue;
  return urlValue;
}

/**
 * The dedicated host for short invite links (PROTOCOL.md §12 "Invite links"). Hardcoded, like the
 * iOS client's equivalent (ShareInvite), so the two emit byte-identical links. It points at the
 * invite host, which resolves the code and hands a browser to the game (a 302) or an unfurler an
 * OpenGraph card, and which iOS claims as a universal link.
 */
const INVITE_ORIGIN = "https://crossy.ing";

/**
 * Build the shareable invite link: the short `https://crossy.ing/<code>` form (PROTOCOL.md §12).
 * It carries only the invite code, the capability a new visitor needs to self-join; no gameId and no
 * name (the receiver resolves those after arriving). A null code means there is nothing to share yet
 * and the popover shows its fallback message. The copy row, the QR, and the system share sheet all
 * encode this one value, byte-identical to the iOS client's ShareInvite. This changes only what the
 * client EMITS: incoming links still arrive as `/game/<id>?code=...` (the invite host redirects to
 * that), which the router and `resolveInviteField` handle unchanged, so old links keep working.
 */
export function buildShareUrl(args: { code: string | null }): string | null {
  const { code } = args;
  if (code === null) return null;
  return `${INVITE_ORIGIN}/${code}`;
}

/** One invite code, in either case (PROTOCOL.md §12; ASCII only, INV-1). */
const CODE = /^[2-9A-HJ-NP-Za-hj-np-z]{8}$/;

const asCode = (text: string): string | null =>
  CODE.test(text) ? text.toUpperCase() : null;

/** Whether somebody pasted a link, or the start of one, and not a code. */
export const looksLikeLink = (text: string): boolean => /[/.:]/.test(text);

/**
 * The invite code in what somebody typed or pasted, or null: the code itself with any spaces or
 * hyphens, a link with `?code=`, `/g/{code}`, or the short link. What the phones read (iOS InviteScan),
 * and a link that lost its `https://` on the way too.
 */
export function inviteCodeIn(text: string): string | null {
  const bare = asCode(text.replace(/[\s-]/g, ""));
  if (bare !== null) return bare;
  const link = text.trim();
  if (!looksLikeLink(link)) return null;
  let url: URL;
  try {
    url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(link) ? link : `https://${link}`,
    );
  } catch {
    return null;
  }
  const named = url.searchParams.get("code");
  if (named !== null) return asCode(named);
  const path = url.pathname.split("/").filter((segment) => segment !== "");
  if (path.length === 2 && path[0] === "g") return asCode(path[1]!);
  return path.length === 1 ? asCode(path[0]!) : null;
}

/**
 * Build the `crossy://` deep link that hands a signed-out invitee straight into the iOS app,
 * bypassing web sign-in. Universal Links already open the app from a QR or a Messages tap, but
 * they refuse to fire for a same-domain Safari tap or from an in-app browser (Discord), which is
 * exactly where an invitee lands on the web. A custom scheme can be invoked from a button on that
 * page, so the invite gate offers it. The shape mirrors the web link (`/game/<id>?code=...`); the
 * app digests it through the same parser as a scanned QR (iOS InviteScan, the `?code=` branch),
 * which reads nothing but the code. A null code means there is no link to offer.
 */
export function buildAppLink(args: {
  gameId: string;
  code: string | null;
}): string | null {
  const { gameId, code } = args;
  if (code === null) return null;
  return `crossy://game/${encodeURIComponent(gameId)}?code=${code}`;
}

/**
 * Build the same-origin path to the `/ios` install landing page, the first-class path for an
 * invitee who does not yet have the app (the beta era: the app is TestFlight-only, so a fresh
 * invitee almost never has it installed). It carries only the code, the one capability a new
 * visitor needs, so once they install and open the app that page can offer a re-entry link. A
 * browser reaching `/ios` stays in the browser because `/ios` is not an app-claimed Universal Link
 * (AASA) path, so the page loads instead of a dead deep link firing. The code alphabet is URL-safe
 * (`^[2-9A-HJ-NP-Z]{8}$`), so it interpolates plainly like `buildShareUrl`, no encoding needed. A
 * null code yields the bare `/ios`, since the install page is worth offering even without a code.
 */
export function buildIosAppUrl(args: { code: string | null }): string {
  const { code } = args;
  if (code === null) return "/ios";
  return `/ios?code=${code}`;
}
