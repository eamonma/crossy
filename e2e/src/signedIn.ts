// A browser of someone with a full account: the web client's own sign-in, found in storage as if they
// had signed in before, against the harness's API. Nothing here reaches a vendor.

import type { Browser, BrowserContext } from "@playwright/test";
import type { SmokeHarness } from "./harness";
import { PINNED } from "./settle";

/** Where the client keeps its sign-in, for an identity service at 127.0.0.1. */
export const SESSION_KEY = "sb-127-auth-token";
/** A sign-in that lasts the day, as the client keeps it. */
export function sessionOf(account: {
  readonly userId: string;
  readonly token: string;
  readonly guest?: boolean;
}): string {
  const day = 24 * 60 * 60;
  return JSON.stringify({
    access_token: account.token,
    refresh_token: "unused",
    token_type: "bearer",
    expires_in: day,
    expires_at: Math.floor(Date.now() / 1000) + day,
    user: {
      id: account.userId,
      aud: "authenticated",
      is_anonymous: account.guest === true,
      app_metadata: {},
      user_metadata: {},
    },
  });
}

/** A browser with storage of its own, signed in to the account. */
export async function signedIn(
  browser: Browser,
  harness: SmokeHarness,
  account: {
    readonly userId: string;
    readonly token: string;
    /** Somebody with no account (harness.guest). */
    readonly guest?: boolean;
  },
  /** Gets every error the pages throw. */
  errors: string[],
): Promise<BrowserContext> {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width: 1440, height: 900 },
    storageState: {
      cookies: [],
      origins: [
        {
          origin: harness.webUrl,
          localStorage: [{ name: SESSION_KEY, value: sessionOf(account) }],
        },
      ],
    },
  });
  context.setDefaultTimeout(15_000);
  await context.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        supabaseUrl: harness.identityUrl,
        supabasePublishableKey: "e2e",
        apiBase: harness.apiUrl,
        guestsEnabled: false,
      },
    }),
  );
  await context.route("**/auth/v1/logout*", (route) =>
    route.fulfill({
      status: 204,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  context.on("page", (page) =>
    page.on("pageerror", (error) => errors.push(error.message)),
  );
  return context;
}
