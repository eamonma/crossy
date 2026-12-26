// The invite host (PROTOCOL.md §12 "Invite links"). A dedicated public host (e.g. crossy.ing)
// that serves the SHORT share link `{invite-host}/{code}` and nothing else. It is host-scoped:
// this middleware owns a request only when the request hostname matches `deps.inviteHost`, and
// otherwise falls straight through to the core API (rest.crossy.party), so the short-link surface
// and the REST API never collide even though both are served by this one process.
//
// Four endpoints, all public and unauthenticated:
//   GET /.well-known/apple-app-site-association  the AASA claiming the host (`/*`, all but `/tv/*`
//     and `/s/*`) for the iOS app, so an installed app opens `{invite-host}/{code}` directly as a universal link.
//   GET /.well-known/assetlinks.json  the same for the Android app (well-known/android.ts); its manifest
//     says which of this host's links it takes: the codes, and neither `/tv/*` nor `/s/*`.
//   GET /tv/{code}  where the QR a TV shows while it waits lands a phone's camera (PROTOCOL.md §12b):
//     a static page that says how to put a room on the TV, the same bytes for every code. See tvPage.
//   GET /{code}  the smart expander. It resolves the code to a game and serves two audiences from
//     one URL: a real browser navigation (Sec-Fetch-Mode: navigate) gets a `302` to the canonical
//     game view `{web-origin}/game/{gameId}?code={code}`, where the existing gate + join flow take
//     over; a link unfurler (no navigate signal, or a previewer's User-Agent) gets a `200`
//     OpenGraph shell that ALSO meta-refreshes a misclassified browser onward, so a human always
//     lands in the game and a bot always reads the OG card (a plain `302` would hand the unfurler
//     the destination's card, not ours).
//
// INV-6 / DESIGN.md §7: the code is shape-gated against the CHECK alphabet BEFORE any DB lookup,
// so garbage never probes the index; a malformed or unknown code is bounced to the web home, never
// an oracle 404, at one address for both, by which home says that the link names no room; and no board state or solution is ever read or rendered here. The host is read
// from the request URL (`new URL(c.req.url).hostname`), which @hono/node-server builds from the
// incoming Host header in production and a test sets by passing an absolute URL; the `Host` header
// itself is a forbidden header the Fetch layer will not let a test set.
import type { Context, MiddlewareHandler } from "hono";
import { Copy } from "@crossy/copy/server";
import { SCREEN_CODE_PATTERN } from "@crossy/protocol";
import { renderPreviewMeta, renderThemeAndIcons } from "@crossy/copy/meta";
import type { AppDeps, ApiEnv } from "../context";
import { INVITE_CODE_PATTERN } from "../games/invite-code";
import { findGameByInviteCode, normalizeInviteCode } from "../games/lookup";
import { htmlText } from "../http/html";
import { clientIp, createRateLimiter } from "../http/rate-limit";
import {
  ANDROID_CERT_FINGERPRINTS,
  ASSET_LINKS_PATH,
  assetLinks,
} from "../well-known/android";

const AASA_PATH = "/.well-known/apple-app-site-association";

/**
 * Per-IP rate limit for `GET /{code}` (defense in depth; Cloudflare's edge rules are primary). The
 * AASA and asset links paths are NOT limited: Apple's CDN and Google fetch them and may retry, and
 * throttling them would break link verification. Generous, a cap on flood and the valid-vs-invalid oracle, not brute
 * force (the code space is 32^8, PROTOCOL.md §12).
 */
const CODE_LIMIT_PER_WINDOW = 60;
const CODE_WINDOW_MS = 60_000;

/**
 * The invite host's app-site-association. It claims the whole host (`{ "/": "/*" }`) because its
 * paths are invite links, so an installed app intercepts `{invite-host}/{code}` as a universal
 * link. All but `/tv/*`, the QR a TV shows while it waits (§12b): the camera that scans it opens
 * the page that says what to do. The app reads no code from that path, so it would open on
 * nothing, and it must never pair from a link anyway. And all but `/s/*`, the page a finished
 * puzzle is shared as: the app has no screen for one, and that page is the whole of what was
 * shared. Apple matches components in order, so the exclusions come first. Fail closed with 404 when no app identifier is
 * configured, exactly as the core AASA does: an unconfigured deploy publishes no association
 * rather than a broken one. Apple's CDN fetches this anonymously and follows no redirect, so it is
 * answered directly with Content-Type application/json.
 */
function serveAasa(
  c: Context<ApiEnv>,
  appleAppId: string | undefined,
): Response {
  if (appleAppId === undefined || appleAppId === "") return c.body(null, 404);
  const aasa = {
    applinks: {
      details: [
        {
          appIDs: [appleAppId],
          components: [
            { "/": "/tv/*", exclude: true },
            { "/": "/s/*", exclude: true },
            { "/": "/*" },
          ],
        },
      ],
    },
  };
  return c.body(JSON.stringify(aasa), 200, {
    "content-type": "application/json",
  });
}

/**
 * The link previewers that fetch a link to draw its card, by a token in their User-Agent. Apple's
 * LinkPresentation (the iOS share sheet header and every Messages bubble) sends
 * `Sec-Fetch-Mode: navigate` under a User-Agent ending `facebookexternalhit/1.1 Facebot
 * Twitterbot/1.0`, so the navigate signal alone would hand it the web game page's generic card. The
 * rest are the unfurlers people paste invites into: Facebook and Messenger, X, Slack, Discord,
 * WhatsApp, Telegram, LinkedIn. Matched case-blind, ASCII only (INV-1): `i` without the `u` flag
 * never folds a non-ASCII letter onto an ASCII one.
 */
const LINK_PREVIEWER =
  /facebookexternalhit|facebot|twitterbot|slackbot|discordbot|whatsapp|telegrambot|linkedinbot/i;

/** Whether a request's User-Agent names a link previewer rather than a person's browser. */
function isLinkPreviewer(userAgent: string | undefined): boolean {
  return userAgent !== undefined && LINK_PREVIEWER.test(userAgent);
}

/**
 * The OpenGraph shell served to a link unfurler (and any request without a browser-navigation
 * signal). Generic copy only, never board state or a solution (INV-6, DESIGN.md §7). Preview
 * metadata is emitted through `@crossy/copy/meta` so every invite link carries the unified
 * 1200x630 invite card (`{webOrigin}/og-invite.jpg`), Twitter tags, and theme chrome. It also
 * forwards a real browser that reached this path without a navigate signal: the meta refresh and
 * the script both replace the location with the game URL, and the visible link is the no-JS
 * fallback, so a human never dead-ends on this page. `shortUrl` and `gameUrl` are built from
 * config, a DB-sourced UUID, and a CHECK-constrained code, none of them raw caller input, so
 * interpolation carries no markup. The words are the server copy table's (join.link,
 * common.appName; copy-catalog.md §8), and the same preview the API's own `/g/{code}` shell shows
 * (games/unfurl.ts).
 */
function inviteShell(
  shortUrl: string,
  gameUrl: string,
  webOrigin: string,
): string {
  const imageOrigin = webOrigin.replace(/\/+$/, "");
  const head = [
    ...renderThemeAndIcons({ iconOrigin: imageOrigin }),
    ...renderPreviewMeta({
      tabTitle: Copy.join.link.tabTitle,
      siteName: Copy.common.appName,
      title: Copy.join.link.title,
      description: Copy.join.link.description,
      url: shortUrl,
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
<meta http-equiv="refresh" content="0; url=${gameUrl}">
</head>
<body>
<p>${htmlText(Copy.join.link.opening)} <a href="${gameUrl}">${htmlText(Copy.join.link.continueLink)}</a></p>
<script>location.replace(${JSON.stringify(gameUrl)})</script>
</body>
</html>
`;
}

/**
 * The page's code reader, as the browser runs it: §12b's one rule ("Reading a code"), the rule the
 * API and every client apply to a typed or scanned code, here applied to the page's own address.
 * ASCII-only casing (INV-1). Plain ES5 in a string, since it ships inline; the invite host's tests
 * run it against the `code` vectors of vectors/party/seat.json.
 */
export const TV_CODE_READER = `function readCode(input) {
  var s = input;
  var head = s.slice(0, 8).replace(/[A-Z]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) + 32);
  });
  var rest = null;
  if (head.slice(0, 8) === "https://") rest = s.slice(8);
  else if (head.slice(0, 7) === "http://") rest = s.slice(7);
  if (rest !== null) {
    var end = rest.search(/[?#]/);
    if (end !== -1) rest = rest.slice(0, end);
    var slash = rest.indexOf("/");
    if (slash === -1) return null;
    var m = /^\\/tv\\/([^\\/]+)$/.exec(rest.slice(slash));
    if (m === null) return null;
    s = m[1];
  }
  s = s.replace(/[\\t\\n\\r -]/g, "").replace(/[a-z]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 32);
  });
  return /${SCREEN_CODE_PATTERN.source}/.test(s) ? s : null;
}`;

/** Fills the code in from the page's own address, as text, only once it reads as a code. */
const TV_CODE_FILL = `(function () {
  var code = readCode(location.href);
  if (code === null) return;
  var box = document.getElementById("tv-code");
  var squares = box.querySelectorAll(".sq");
  for (var i = 0; i < squares.length; i++) squares[i].textContent = code.charAt(i);
  box.querySelector(".squares").setAttribute("aria-label", code.split("").join(" "));
  box.hidden = false;
})();`;

/**
 * The page behind the TV's QR (PROTOCOL.md §12b, step 2). A phone's camera that scans the code on
 * a TV waiting to show a room lands here, and nothing it does pairs: no form, no call to the API,
 * no link that carries the code on. It says to open the room and choose Show on a TV, the only way
 * a room reaches a screen, and shows the TV's code large to type there.
 *
 * It is the same page for every code, byte for byte, as §12b says: the code is never looked up and
 * never put in the markup. The page's own script reads it from the address by §12b's rule and
 * writes it in as text; a malformed one, or no script, leaves the code out and the words still say
 * what to do. `no-referrer`, so following the page's one link never carries the code on.
 *
 * It lives here rather than on the web origin because §12b puts it here, the QR then lands in one
 * hop, and a static page needs none of the web app: no sign-in, no bundle, nothing that could pair.
 * It wears the TV's night, so the phone reads as part of the screen across the room.
 */
function tvPage(webOrigin: string): string {
  const origin = webOrigin.replace(/\/+$/, "");
  const head = renderThemeAndIcons({ iconOrigin: origin }).join("\n");
  const square = '<span class="sq"></span>';
  const group = `<span class="group">${square.repeat(3)}</span>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>${htmlText(Copy.join.tvLink.tabTitle)}</title>
${head}
<style>
:root{color-scheme:dark}
html,body{margin:0;background:#121118}
body{min-height:100vh;min-height:100svh;display:flex;align-items:center;justify-content:center;color:#edeae2;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
main{box-sizing:border-box;width:100%;max-width:27rem;padding:3.5rem 1.75rem calc(3.5rem + env(safe-area-inset-bottom))}
h1{margin:0;font-size:1.875rem;line-height:1.12;font-weight:650;letter-spacing:-.015em;text-wrap:balance}
.how{margin:1rem 0 0;font-size:1.0625rem;line-height:1.45;color:#a3a5b4;text-wrap:pretty}
.code{margin:2.75rem 0 0}
.label{margin:0 0 .875rem;font-size:.875rem;color:#747686}
.squares{display:flex;gap:1.125rem}
.group{display:flex;box-shadow:0 0 2.75rem .25rem rgb(237 234 226/.08)}
.sq{--s:min(3.5rem,calc((100vw - 4.75rem) / 6));display:grid;place-items:center;box-sizing:border-box;width:var(--s);height:var(--s);margin-left:-2px;border:2px solid #4b4c58;background:#3b3c47;color:#edeae2;font-family:ui-serif,"Times New Roman",serif;font-size:calc(var(--s) * .6);font-weight:500;font-variant-numeric:lining-nums tabular-nums;line-height:1}
.sq:first-child{margin-left:0}
.why{margin:2.75rem 0 0;font-size:.9375rem;line-height:1.45;color:#747686;text-wrap:pretty}
.open{display:inline-block;margin:2rem 0 0;padding:.75rem 1.375rem;border:1.5px solid #4b4c58;border-radius:999px;color:#edeae2;font-size:1rem;font-weight:550;text-decoration:none}
.open:focus-visible{outline:2px solid #a3a5b4;outline-offset:3px}
[hidden]{display:none!important}
</style>
</head>
<body>
<main>
<h1>${htmlText(Copy.join.tvLink.title)}</h1>
<p class="how">${htmlText(Copy.join.tvLink.how)}</p>
<section class="code" id="tv-code" hidden>
<p class="label">${htmlText(Copy.join.tvLink.codeLabel)}</p>
<div class="squares" role="img">${group}${group}</div>
</section>
<p class="why">${htmlText(Copy.join.tvLink.why)}</p>
<a class="open" href="${origin}/">${htmlText(Copy.join.tvLink.openCrossy)}</a>
</main>
<script>
${TV_CODE_READER}
${TV_CODE_FILL}
</script>
</body>
</html>
`;
}

/**
 * Host-scoped middleware for the invite host. Returns a pass-through no-op unless BOTH `inviteHost`
 * and `webOrigin` are configured: a half-configured deploy (a host with nothing to redirect to)
 * fails safe by staying disabled rather than 302-ing to an empty target. When enabled, it inspects
 * the request hostname and either owns the request (invite host) or forwards it to the core API
 * (any other host).
 */
export function inviteHostMiddleware(deps: AppDeps): MiddlewareHandler<ApiEnv> {
  const inviteHost = deps.inviteHost?.toLowerCase();
  const webOrigin = deps.webOrigin;
  if (
    inviteHost === undefined ||
    inviteHost === "" ||
    webOrigin === undefined ||
    webOrigin === ""
  ) {
    return async (_c, next) => {
      await next();
    };
  }

  const home = `${webOrigin}/`;
  // Home, told that a link named no room (linkUnknown in apps/web/src/nav.ts).
  const lost = `${home}?link=unknown`;
  const tv = tvPage(webOrigin);
  const limiter = createRateLimiter({
    limit: CODE_LIMIT_PER_WINDOW,
    windowMs: CODE_WINDOW_MS,
  });
  return async (c, next) => {
    const host = new URL(c.req.url).hostname.toLowerCase();
    if (host !== inviteHost) return next();

    // From here down this request is on the invite host and this middleware answers it end to end;
    // it never falls through to the core routes (nor to CORS, which invite navigations do not need).
    if (c.req.method !== "GET") return c.redirect(home, 302);

    const path = c.req.path;
    if (path === AASA_PATH) return serveAasa(c, deps.appleAppId);
    if (path === ASSET_LINKS_PATH)
      return c.body(
        JSON.stringify(assetLinks(ANDROID_CERT_FINGERPRINTS)),
        200,
        {
          "content-type": "application/json",
        },
      );

    // The completion share surface (SHARE.md wave S2) lives at `/s/{token}` on this same public host,
    // so its links read `https://{invite-host}/s/{token}`. It is not an invite code (two segments),
    // so it falls through to the core `/s` routes rather than the single-segment expander below.
    if (path === "/s" || path.startsWith("/s/")) return next();

    // The TV's QR, `/tv/{code}`: one page for every code, and nothing below it. No db read and no
    // rate limit: the page is static, so it is no oracle and costs nothing to serve.
    if (path === "/tv" || path.startsWith("/tv/")) {
      if (path.slice(4).replace(/\/+$/, "").includes("/"))
        return c.redirect(home, 302);
      return c.html(tv, 200, { "cache-control": "public, max-age=3600" });
    }

    // Exactly one path segment is the code. The root, or any deeper path, carries no code: bounce
    // to the web home.
    const segment = path.replace(/^\/+/, "").replace(/\/+$/, "");
    if (segment === "" || segment.includes("/")) return c.redirect(home, 302);

    // Per-IP rate limit before any normalization or DB probe (a plain-text 429, since this host
    // serves HTML/redirects, not the JSON API). The well-known paths above are intentionally not limited.
    const gate = limiter.check(clientIp(c));
    if (!gate.ok) {
      return c.text(Copy.common.page.tooManyRequests, 429, {
        "retry-after": String(gate.retryAfterSec),
      });
    }

    const code = normalizeInviteCode(decodeURIComponent(segment));
    // Shape-gate before any DB touch: a code that cannot be a real code never probes the index.
    if (!INVITE_CODE_PATTERN.test(code)) return c.redirect(lost, 302);

    const found = await findGameByInviteCode(deps.db, code);
    // Unknown code bounces to the web home, not a 404: the code is the lookup key, so there is no
    // game existence to protect, and a home redirect gives no valid-vs-invalid oracle a 404 would.
    if (found === null) return c.redirect(lost, 302);

    const shortUrl = `https://${inviteHost}/${found.inviteCode}`;
    const gameUrl = `${webOrigin}/game/${encodeURIComponent(found.gameId)}?code=${found.inviteCode}`;

    // A real browser navigation gets a clean 302 straight into the game. Everything else (a link
    // unfurler, curl, an old browser) gets the OG shell, which also forwards a browser onward. A
    // previewer that sends the navigate signal anyway, as Apple's does, is an unfurler, not a person.
    if (
      c.req.header("sec-fetch-mode") === "navigate" &&
      !isLinkPreviewer(c.req.header("user-agent"))
    ) {
      return c.redirect(gameUrl, 302);
    }
    return c.html(inviteShell(shortUrl, gameUrl, webOrigin), 200, {
      "cache-control": "public, max-age=300",
    });
  };
}
