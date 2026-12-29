// The page the browser extension opens to sign itself in with an email code (apps/extension/DESIGN.md,
// "Email"). main.tsx sends it here before the identity is built, as it does the TV, so the page never
// opens the website's session. nginx serves it with frame rules of its own. Pure.

/** Fixed by the extension: settings.ts EMAIL_PAGE_URL there, and its content script's match. */
export const EXTENSION_EMAIL_PATH = "/auth/ext/email";

export function isExtensionEmailPath(pathname: string): boolean {
  return pathname === EXTENSION_EMAIL_PATH;
}
