// Platform detection for surfaces that only make sense on one OS. Kept pure (userAgent and
// maxTouchPoints arrive as arguments, never read off `navigator` here) so the branch is unit
// tested rather than guessed at. Its callers: the invite gate offers a `crossy://` app handoff
// only where the iOS app can exist (domain/invite buildAppLink), and the email link page offers
// `crossy://auth/confirm` wherever either native app can exist (domain/confirm), and New game names the
// browser extension only where a browser can have it (newGame/AddPuzzle.tsx).

/**
 * True on iPhone, iPad, or iPod. iPadOS 13+ defaults to a desktop user agent that says
 * "Macintosh", so a Mac-looking agent with a touch screen (maxTouchPoints > 1) is an iPad, not a
 * trackpad Mac (which reports 0). This is the standard, and only reliable, way to tell them apart
 * from the client.
 */
export function isAppleMobile(
  userAgent: string,
  maxTouchPoints: number,
): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** True on Android, whose browsers put "Android" in every agent (phones and tablets alike). */
export function isAndroid(userAgent: string): boolean {
  return /Android/.test(userAgent);
}

/** True where a native Crossy app can exist to take a `crossy://` link: iOS, iPadOS, Android. */
export function canHaveCrossyApp(
  userAgent: string,
  maxTouchPoints: number,
): boolean {
  return isAppleMobile(userAgent, maxTouchPoints) || isAndroid(userAgent);
}

/** True where a browser can have the Crossy extension: on a computer, and never on a phone or a tablet. */
export function canHaveExtension(
  userAgent: string,
  maxTouchPoints: number,
): boolean {
  return !canHaveCrossyApp(userAgent, maxTouchPoints);
}
