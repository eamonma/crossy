// The public side of a shared solve (design/post-game/SHARE.md; PROTOCOL.md section 12). Two routes with no sign-in,
// behind one token that cannot be guessed:
//   GET /s/{token}           the page: the tags a chat reads for its preview, and the page a person opens (shell.ts)
//   GET /s/{token}/card.png  the pictures (record/), drawn away from the thread that answers here
//
// INV-6: both are made from who owns each square, the order they went in and display words (cardData.ts), and no letter
// of the board is read. An unknown, a revoked and a malformed token all come to the same soft 404, so nobody learns from
// it which are real. The limit for one address is the invite's own, a cap on a flood in front of Cloudflare's rules and
// not a guard on the token (there are 2^256).
import { Hono } from "hono";
import { and, eq, isNull } from "drizzle-orm";
import { schema } from "@crossy/db";
import { Copy } from "@crossy/copy/server";
import { renderThemeAndIcons } from "@crossy/copy/meta";
import { escapeXml } from "@crossy/share-card";
import type { AppDeps, ApiEnv } from "../context";
import { htmlText } from "../http/html";
import { publicOrigin } from "../http/origin";
import { clientIp, createRateLimiter } from "../http/rate-limit";
import { assembleShareCard } from "./cardData";
import { createPainter } from "./record/painter";
import type { Asked, Shape } from "./record/solve";
import { shareShell } from "./shell";
import { SHARE_TOKEN_PATTERN } from "./token";

/**
 * Per-IP rate limit for the public share routes (defense in depth; Cloudflare's edge rules are
 * primary). Unauthenticated and third-party-cached, so it is keyed by client IP; generous, a cap on
 * flood and the valid-vs-invalid oracle, not brute force (the token space is 2^256). The same shape
 * the invite unfurl uses.
 */
const SHARE_LIMIT_PER_WINDOW = 60;
const SHARE_WINDOW_MS = 60_000;

/** A completed game's card is immutable (INV-4), so its shell and PNG are safe to cache for a long
 * time at the edge and in the browser. `immutable` tells a client never to revalidate. */
const CARD_CACHE_CONTROL = "public, max-age=31536000, immutable";
/** The page's words are the same for as long, but the page itself may change, so it is kept a shorter
 * while, matching the invite shell's posture. */
const SHELL_CACHE_CONTROL = "public, max-age=3600";

/** The soft 404: a generic HTML page with no OpenGraph card and no hint of why the link is dead
 * (unknown, revoked, or malformed all land here), so the surface confirms nothing about the token.
 * Served at status 404 so a crawler treats it as not-found, never indexing a dead link. Its words
 * are the server copy table's (share.page.notFound, share.page.openApp), escaped as text. */
function notFoundShell(appOrigin: string): string {
  const chrome = renderThemeAndIcons({ iconOrigin: appOrigin }).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${chrome}
<title>${htmlText(Copy.common.appName)}</title>
</head>
<body>
<h1>${htmlText(Copy.share.page.notFound.title)}</h1>
<p>${htmlText(Copy.share.page.notFound.body)} <a href="${escapeXml(appOrigin)}">${htmlText(Copy.share.page.openApp)}</a></p>
</body>
</html>
`;
}

/**
 * The two parameters a picture has (PROTOCOL.md section 12). With neither it is a link's own, wide and light. The phones
 * ask for `portrait` on the ground they are on, and the page behind the link for its own two.
 */
const VARIANTS: Readonly<Record<string, Shape>> = {
  og: "wide",
  portrait: "tall",
  page: "page",
  "page-tall": "pageTall",
};
const GROUNDS: Readonly<Record<string, boolean>> = { light: false, dark: true };
/**
 * The website reads a picture to send it on, from another origin. A copy that was kept for somebody's chat, who has no
 * origin, has to do for the website too, so every answer is open and not only one that was asked for from there. The
 * address is the whole permission, and no cookie goes with it.
 */
const OPEN = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "retry-after",
} as const;
/** How long whoever finds everyone waiting is asked to stay away, in seconds. */
const COME_BACK = 5;

/** Null for a value that is neither: the same soft 404 as a token that is not real, which names nothing. */
function askedFor(
  variant = "og",
  ground = "light",
): Omit<Asked, "solve"> | null {
  if (!Object.hasOwn(VARIANTS, variant) || !Object.hasOwn(GROUNDS, ground))
    return null;
  return { shape: VARIANTS[variant]!, dark: GROUNDS[ground]! };
}

/**
 * Resolve an ACTIVE (non-revoked) share token to its gameId. A malformed token is shape-rejected
 * before any DB probe (so garbage never touches the index), and a revoked one is filtered out in
 * SQL, so both return null exactly as an unknown token does: one soft 404, no oracle.
 */
async function resolveActiveToken(
  deps: AppDeps,
  token: string,
): Promise<string | null> {
  if (!SHARE_TOKEN_PATTERN.test(token)) return null;
  const rows = await deps.db
    .select({ gameId: schema.shareTokens.gameId })
    .from(schema.shareTokens)
    .where(
      and(
        eq(schema.shareTokens.token, token),
        isNull(schema.shareTokens.revokedAt),
      ),
    )
    .limit(1);
  return rows[0]?.gameId ?? null;
}

export function shareRoutes(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>();
  const limiter = createRateLimiter({
    limit: SHARE_LIMIT_PER_WINDOW,
    windowMs: SHARE_WINDOW_MS,
  });
  const painter = deps.painter ?? createPainter();
  // The app origin a human is sent to: the configured web origin, else the request origin (which
  // also serves these routes). Never raw caller input.
  const appOriginOf = (reqUrl: string): string =>
    deps.webOrigin !== undefined && deps.webOrigin !== ""
      ? deps.webOrigin
      : publicOrigin(reqUrl);

  // A picture, kept for a year by whatever is between (a completed game never changes).
  app.get("/:token/card.png", async (c) => {
    const gate = limiter.check(clientIp(c));
    if (!gate.ok) {
      return c.text(Copy.common.page.tooManyRequests, 429, {
        "retry-after": String(gate.retryAfterSec),
      });
    }
    // Before the token is looked for, so that nothing malformed touches the database.
    const asked = askedFor(c.req.query("variant"), c.req.query("ground"));
    if (asked === null) return c.text(Copy.share.page.notFound.title, 404);
    const gameId = await resolveActiveToken(deps, c.req.param("token"));
    if (gameId === null) return c.text(Copy.share.page.notFound.title, 404);
    const assembly = await assembleShareCard(deps.db, gameId);
    if (assembly === null) return c.text(Copy.share.page.notFound.title, 404);
    const picture = await painter.paint({ ...asked, solve: assembly.solve });
    if (picture === null)
      return c.text(Copy.common.page.tooManyRequests, 503, {
        ...OPEN,
        "retry-after": String(COME_BACK),
        "cache-control": "no-store",
      });
    return c.body(picture, 200, {
      ...OPEN,
      "content-type": "image/png",
      "cache-control": CARD_CACHE_CONTROL,
    });
  });

  // The page.
  app.get("/:token", async (c) => {
    const gate = limiter.check(clientIp(c));
    if (!gate.ok) {
      return c.text(Copy.common.page.tooManyRequests, 429, {
        "retry-after": String(gate.retryAfterSec),
      });
    }
    const appOrigin = appOriginOf(c.req.url);
    const gameId = await resolveActiveToken(deps, c.req.param("token"));
    if (gameId === null) {
      return c.html(notFoundShell(appOrigin), 404, {
        "cache-control": "no-store",
      });
    }
    const assembly = await assembleShareCard(deps.db, gameId);
    if (assembly === null) {
      return c.html(notFoundShell(appOrigin), 404, {
        "cache-control": "no-store",
      });
    }
    // On the origin the page was fetched from, so its pictures are found on the public share host and on the API's own.
    const shareUrl = `${publicOrigin(c.req.url)}/s/${c.req.param("token")}`;
    return c.html(shareShell({ shareUrl, appOrigin, assembly }), 200, {
      "cache-control": SHELL_CACHE_CONTROL,
    });
  });

  return app;
}
