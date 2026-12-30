// GET /g/{code}: the shareable invite link (PROTOCOL.md §12; DESIGN.md §7). The normative
// behavior is one row: public, an "HTML shell with OpenGraph tags for link unfurlers". Link
// unfurlers do not execute JavaScript, so the SPA cannot serve its own preview (DESIGN.md
// §7); this route answers unauthenticated (no auth middleware) with a static-copy shell. On
// iOS the same URL is a universal link: the AASA file claims `/g/*` (well-known/routes.ts),
// so the app intercepts it and this shell is the browser and unfurler fallback.
//
// INV-6 by construction: the response is built from nothing but the stored invite code. No
// puzzle content is read at all — not the snapshot, not the title or author (§12 pins those
// to GET /puzzles and GET /games only), not the game name, not membership. The endpoint is
// public and third-party-cached, so it MUST NOT expose board state (DESIGN.md §7); the
// OpenGraph copy is therefore generic. The code is resolved with the exact join-by-code
// normalization (INV-1, `findGameByInviteCode`), and the rendered code is the DB row's own
// value, CHECK-constrained to `^[2-9A-HJ-NP-Z]{8}$`, so it cannot carry markup and raw
// caller input is never echoed.
import { Hono } from "hono";
import { Copy } from "@crossy/copy/server";
import { renderPreviewMeta, renderThemeAndIcons } from "@crossy/copy/meta";
import type { AppDeps, ApiEnv } from "../context";
import { fail } from "../http/errors";
import { publicOrigin } from "../http/origin";
import { htmlMessage, htmlText } from "../http/html";
import { clientIp, createRateLimiter } from "../http/rate-limit";
import { findGameByInviteCode } from "./lookup";

/**
 * Per-IP rate limit for the public unfurl (defense in depth; Cloudflare's edge rules are primary).
 * Unauthenticated and third-party-cached, so it is keyed by client IP; generous, a cap on flood and
 * the valid-vs-invalid oracle, not brute force (the code space is 32^8, PROTOCOL.md §12).
 */
const UNFURL_LIMIT_PER_WINDOW = 60;
const UNFURL_WINDOW_MS = 60_000;

const DEFAULT_WEB_ORIGIN = "https://crossy.party";

/**
 * The HTML shell. `code` is the stored invite code (safe alphabet by CHECK constraint).
 * OpenGraph and Twitter tags are emitted through `@crossy/copy/meta`, matching the short invite
 * host (`invite-host/routes.ts`): generic copy only (INV-6) plus the unified 1200x630 invite
 * preview card (`{webOrigin}/og-invite.jpg`). The words are the server copy table's (join.link,
 * common.appName; copy-catalog.md §8); the code is an arg, escaped and set in bold.
 */
function shell(code: string, pageUrl: string, webOrigin: string): string {
  const imageOrigin = webOrigin.replace(/\/+$/, "");
  const head = [
    ...renderThemeAndIcons({ iconOrigin: imageOrigin }),
    ...renderPreviewMeta({
      tabTitle: Copy.join.link.tabTitle,
      siteName: Copy.common.appName,
      title: Copy.join.link.title,
      description: Copy.join.link.description,
      url: pageUrl,
      image: {
        url: `${imageOrigin}/og-invite.jpg`,
        alt: Copy.join.link.imageAlt,
      },
    }),
  ].join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
</head>
<body>
<h1>${htmlText(Copy.join.link.title)}</h1>
<p>${htmlMessage((a) => Copy.join.link.body({ code: a.code }), { code }, { code: (e) => `<strong>${e}</strong>` })}</p>
</body>
</html>
`;
}

export function unfurlRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const limiter = createRateLimiter({
    limit: UNFURL_LIMIT_PER_WINDOW,
    windowMs: UNFURL_WINDOW_MS,
  });
  const webOrigin =
    deps.webOrigin !== undefined && deps.webOrigin !== ""
      ? deps.webOrigin
      : DEFAULT_WEB_ORIGIN;

  app.get("/:code", async (c) => {
    // Rate-limit before the DB probe (per IP). A plain-text 429 rather than the JSON error
    // envelope, since this route serves HTML to unfurlers and browsers, not the REST API.
    const gate = limiter.check(clientIp(c));
    if (!gate.ok) {
      return c.text(Copy.common.page.tooManyRequests, 429, {
        "retry-after": String(gate.retryAfterSec),
      });
    }
    const found = await findGameByInviteCode(deps.db, c.req.param("code"));
    if (found === null) {
      // §12 pins no rejection shape for this route, so the REST error envelope applies, and
      // the join-by-code reasoning transfers: the code is the lookup key, so there is no
      // game existence to protect (GAME_NOT_FOUND, 404). A malformed code lands here too:
      // it can match no stored code (CHECK constraint), so it is the same not-found.
      return fail(c, "GAME_NOT_FOUND", "no game with that code");
    }
    const pageUrl = `${publicOrigin(c.req.url)}/g/${found.inviteCode}`;
    return c.html(shell(found.inviteCode, pageUrl, webOrigin));
  });

  return app;
}
