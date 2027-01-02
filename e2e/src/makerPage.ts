// A page of someone with a full account, from the built client as static files: signed in, with the few
// answers it needs from the API given here, and no backend. The Studio opens for nobody else.

import type { Browser, Page } from "@playwright/test";
import { PINNED } from "./settle";
import { SESSION_KEY, sessionOf } from "./signedIn";

export const API = "http://127.0.0.1:9/api";

export async function makerPage(
  browser: Browser,
  webUrl: string,
  path: string,
  {
    features = [],
    width,
    height,
    phone = false,
    ready,
  }: {
    /** Those on for the account. Without `studio` its puzzles stay on this device. */
    features?: readonly string[];
    width: number;
    height: number;
    phone?: boolean;
    /** The page, before it goes anywhere. */
    ready?: (page: Page) => void | Promise<void>;
  },
): Promise<Page> {
  const context = await browser.newContext({
    ...PINNED,
    viewport: { width, height },
    ...(phone && { isMobile: true, hasTouch: true }),
    reducedMotion: "reduce",
    storageState: {
      cookies: [],
      origins: [
        {
          origin: webUrl,
          localStorage: [
            {
              name: SESSION_KEY,
              value: sessionOf({ userId: "ada", token: "token" }),
            },
          ],
        },
      ],
    },
  });
  await context.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        supabaseUrl: "http://127.0.0.1:9",
        supabasePublishableKey: "e2e",
        apiBase: API,
        guestsEnabled: false,
      },
    }),
  );
  await context.route(`${API}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization, content-type",
    };
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    if (pathname.endsWith("/me"))
      return route.fulfill({
        headers,
        json: {
          userId: "ada",
          displayName: "Ada",
          isAnonymous: false,
          avatarUrl: null,
          needsName: false,
          reactionSet: null,
          features,
        },
      });
    if (pathname.endsWith("/games"))
      return route.fulfill({ headers, json: { games: [] } });
    // The Studio keeps on this device what the account does not take.
    return route.fulfill({ status: 503, headers, json: {} });
  });
  const page = await context.newPage();
  await ready?.(page);
  await page.goto(`${webUrl}${path}`);
  return page;
}
