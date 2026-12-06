// The email link page's hand-off into the native app. The email link is https
// (`/auth/confirm?token_hash=...&type=...`); when a phone opens it in a browser rather than the app
// (a mail app's in-app browser, or Android before App Links), this page offers the same two values
// on the app's custom scheme. Both apps route `crossy://auth/confirm` to completeMagicLink: iOS
// through DeepLinkRouter and AuthConfirm, Android through its manifest filter and DeepLinkRouter.

/**
 * Build the `crossy://auth/confirm` link for a token hash and type, or null without a token. The
 * type defaults to `email` when missing or empty, as the page's own verify does; an empty type would
 * otherwise make the apps drop the link. Both values are opaque server tokens, so both are encoded.
 */
export function buildConfirmAppLink(args: {
  tokenHash: string | null;
  type: string | null;
}): string | null {
  const { tokenHash, type } = args;
  if (tokenHash === null || tokenHash === "") return null;
  const linkType = type === null || type === "" ? "email" : type;
  return `crossy://auth/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=${encodeURIComponent(linkType)}`;
}
