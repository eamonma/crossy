// Invite host tests (PROTOCOL.md §12 "Invite links"). Driven through the real composed app
// (`buildApp`), so what is proven is the host-scoped wiring: the invite host owns its own two
// endpoints, the core API host is untouched, and a malformed code is bounced without ever touching
// the database. The DB-backed paths (a real code resolving to a game, the two-audience response)
// live in the integration suite (api.test.ts), which has a Postgres and can mint invite codes; here
// the db is a stub that throws on any touch, so the shape-gate's "no DB probe" claim is enforced.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createFakeAuthProvider } from "@crossy/auth";
import { Copy } from "@crossy/copy/server";
import type { Hono } from "hono";
import { buildApp } from "../app";
import { htmlText } from "../http/html";
import { TV_CODE_READER } from "./routes";
import type { ApiEnv } from "../context";
import type { Db } from "../db/client";

const INVITE_HOST = "crossy.ing";
const WEB_ORIGIN = "https://crossy.party";
const APP_ID = "TEAMID1234.com.example.crossy";
const AASA_PATH = "/.well-known/apple-app-site-association";

// The invite host holds no database read on any path this suite exercises (AASA, host fall-through,
// and the pre-DB shape-gate); any touch is a test failure, not a hang.
const dbStub = new Proxy(
  {},
  {
    get(_target, prop) {
      throw new Error(`invite-host suite touched the db (${String(prop)})`);
    },
  },
) as Db;

async function makeApp(opts: {
  inviteHost?: string;
  webOrigin?: string;
  appleAppId?: string;
}): Promise<Hono<ApiEnv>> {
  const auth = await createFakeAuthProvider();
  return buildApp({
    db: dbStub,
    authPort: auth,
    sessionWsBase: "wss://session.crossy.test",
    ...(opts.inviteHost !== undefined ? { inviteHost: opts.inviteHost } : {}),
    ...(opts.webOrigin !== undefined ? { webOrigin: opts.webOrigin } : {}),
    ...(opts.appleAppId !== undefined ? { appleAppId: opts.appleAppId } : {}),
  });
}

const enabled = { inviteHost: INVITE_HOST, webOrigin: WEB_ORIGIN };

describe("invite host: AASA (PROTOCOL.md §12; universal links)", () => {
  it("claims the whole host (/*) but the TV's QR when an app identifier is configured", async () => {
    const app = await makeApp({ ...enabled, appleAppId: APP_ID });
    const res = await app.request(`https://${INVITE_HOST}${AASA_PATH}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({
      applinks: {
        details: [
          {
            appIDs: [APP_ID],
            // §12b: a camera that scans a TV's QR opens the page that says what to do, never the
            // app, which reads no code from /tv/{code} and would open on nothing.
            components: [{ "/": "/tv/*", exclude: true }, { "/": "/*" }],
          },
        ],
      },
    });
  });

  it("fails closed with 404 when no app identifier is configured", async () => {
    const app = await makeApp(enabled);
    const res = await app.request(`https://${INVITE_HOST}${AASA_PATH}`);
    expect(res.status).toBe(404);
  });
});

describe("invite host: GET /{code} pre-DB behavior (PROTOCOL.md §12; INV-6)", () => {
  it("bounces a malformed code to the web home WITHOUT probing the db (shape-gate)", async () => {
    const app = await makeApp(enabled);
    // "not-a-code" normalizes to too-short/illegal, so it fails the shape-gate; the dbStub throws
    // if the handler ever reaches a lookup, so a pass here proves the gate short-circuits first.
    const res = await app.request(`https://${INVITE_HOST}/not-a-code`, {
      headers: { "sec-fetch-mode": "navigate" },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${WEB_ORIGIN}/`);
  });

  it("bounces the bare root (no code) to the web home", async () => {
    const app = await makeApp(enabled);
    const res = await app.request(`https://${INVITE_HOST}/`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${WEB_ORIGIN}/`);
  });

  it("bounces a non-GET on the invite host to the web home", async () => {
    const app = await makeApp(enabled);
    const res = await app.request(`https://${INVITE_HOST}/ABCD2345`, {
      method: "POST",
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${WEB_ORIGIN}/`);
  });
});

describe("invite host: host-scoping (the core API host is untouched)", () => {
  it("passes a core-host request straight through (GET /health still answers)", async () => {
    const app = await makeApp(enabled);
    const res = await app.request("http://localhost/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("does NOT treat a core-host /{code}-shaped path as an invite link (404, not a redirect)", async () => {
    const app = await makeApp(enabled);
    const res = await app.request("http://localhost/ABCD2345");
    // No such route on the core API host, so a plain 404; the invite host's redirect behavior is
    // scoped to its own hostname and never leaks onto the API.
    expect(res.status).toBe(404);
  });

  it("leaves the core AASA claiming /g/* (the invite middleware does not hijack it)", async () => {
    const app = await makeApp({ ...enabled, appleAppId: APP_ID });
    const res = await app.request(`http://localhost${AASA_PATH}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      applinks: { details: { components: Record<string, string>[] }[] };
    };
    expect(body.applinks.details.flatMap((d) => d.components)).toEqual([
      { "/": "/g/*" },
    ]);
  });

  it("is a no-op when inviteHost is unset: an invite-host path falls through to the core API", async () => {
    const app = await makeApp({ webOrigin: WEB_ORIGIN }); // no inviteHost
    const res = await app.request(`https://${INVITE_HOST}/ABCD2345`);
    expect(res.status).toBe(404); // core API has no such route; no redirect
  });
});

describe("invite host: GET /tv/{code}, where the TV's QR lands a phone (PROTOCOL.md §12b)", () => {
  const navigate = { headers: { "sec-fetch-mode": "navigate" } };

  it("answers a phone's camera with a page that says what to do, never a redirect or a db read", async () => {
    const app = await makeApp(enabled);
    const res = await app.request(`https://${INVITE_HOST}/tv/K7X4PM`, navigate);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    for (const words of [
      Copy.join.tvLink.title,
      Copy.join.tvLink.how,
      Copy.join.tvLink.codeLabel,
      Copy.join.tvLink.why,
      Copy.join.tvLink.openCrossy,
    ])
      expect(html).toContain(htmlText(words));
    expect(html).toContain(`href="${WEB_ORIGIN}/"`);
  });

  it("§12b: is the same page for every code, a malformed one and none included", async () => {
    const app = await makeApp(enabled);
    const pages = await Promise.all(
      ["/tv/K7X4PM", "/tv/abc-347", "/tv/not-a-code", "/tv/", "/tv"].map(
        async (path) =>
          (await app.request(`https://${INVITE_HOST}${path}`, navigate)).text(),
      ),
    );
    for (const page of pages) expect(page).toBe(pages[0]);
  });

  it("§12b: never pairs: no form, no call to the API, the code never in its markup or a link", async () => {
    const app = await makeApp(enabled);
    const html = await (
      await app.request(`https://${INVITE_HOST}/tv/K7X4PM`, navigate)
    ).text();
    expect(html).not.toContain("K7X4PM");
    expect(html).not.toMatch(/<form|fetch\(|XMLHttpRequest|\/screens/);
    // The code rides the page's own URL; following its link never sends it on as a Referer.
    expect(html).toContain('<meta name="referrer" content="no-referrer">');
  });

  it("bounces a deeper /tv path to the web home, as any other path with no code", async () => {
    const app = await makeApp(enabled);
    const res = await app.request(`https://${INVITE_HOST}/tv/K7X4PM/x`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${WEB_ORIGIN}/`);
  });
});

interface CodeCase {
  readonly name: string;
  readonly when: { readonly code?: string };
  readonly then: { readonly code: string } | { readonly invalid: true };
}

describe("invite host: the /tv page reads its code by §12b's one rule (vectors/party/seat.json, INV-1)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const cases = (
    JSON.parse(
      readFileSync(
        resolve(here, "../../../../vectors/party/seat.json"),
        "utf8",
      ),
    ) as CodeCase[]
  ).filter((c) => c.when.code !== undefined);
  // The reader the page carries, as the browser runs it.
  const readCode = new Function(`${TV_CODE_READER}; return readCode;`)() as (
    s: string,
  ) => string | null;

  it("has code cases", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  for (const c of cases) {
    it(c.name, () => {
      const read = readCode(c.when.code!);
      expect(read === null ? { invalid: true } : { code: read }).toEqual(
        c.then,
      );
    });
  }

  it("reads the page's own address, the QR's link", () => {
    expect(readCode(`https://${INVITE_HOST}/tv/K7X4PM`)).toBe("K7X4PM");
    expect(readCode(`https://${INVITE_HOST}/tv/K7X4PM?utm=x`)).toBe("K7X4PM");
    expect(readCode(`https://${INVITE_HOST}/tv/`)).toBeNull();
    expect(readCode(`https://${INVITE_HOST}/tv/%3Cb%3E`)).toBeNull();
  });
});
