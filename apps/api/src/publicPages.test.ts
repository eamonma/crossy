// The pages the API renders for a person (docs/design/copy-catalog.md §8, "Pages the servers
// render"): the share link's page and its states, both invite link pages, and the plain-text bodies
// a browser shows on those routes. Driven through the real composed app; the three helpers that
// would touch the database (the share assembly, the PNG raster, the invite code lookup) are stubbed,
// so this suite needs no Postgres. routes.test.ts and api.test.ts keep the database-backed paths.
//
// Two proofs. With the real server table, each page carries the catalog's words where they belong
// and a hostile title still cannot inject markup. With every catalog string bracketed (a pseudo
// table), every word a person can read on these pages is bracketed: nothing is worded in code.
import { describe, expect, it, vi } from "vitest";
import { createFakeAuthProvider } from "@crossy/auth";
import { Copy } from "@crossy/copy/server";
import { escapeHtml } from "@crossy/copy/meta";
import { escapeXml } from "@crossy/share-card";
import type { ShareAssembly } from "./share/cardData";

const pseudo = vi.hoisted(() => ({ on: false }));
const stub = vi.hoisted(() => ({
  assembly: null as unknown,
}));

vi.mock("@crossy/copy/server", async (orig) => {
  const real = await orig<Record<string, unknown>>();
  const open = "⟦";
  const close = "⟧";
  const deep = (obj: object): object =>
    new Proxy(obj, {
      get(target, prop) {
        const v: unknown = Reflect.get(target, prop);
        if (typeof v === "string") return pseudo.on ? open + v + close : v;
        if (typeof v === "function") {
          return (...args: unknown[]) => {
            const out = (v as (...a: unknown[]) => string)(...args);
            return pseudo.on ? open + out + close : out;
          };
        }
        if (v !== null && typeof v === "object") return deep(v);
        return v;
      },
    });
  return Object.fromEntries(
    Object.entries(real).map(([k, v]) => [
      k,
      v !== null && typeof v === "object" ? deep(v) : v,
    ]),
  );
});
vi.mock("./share/cardData", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  assembleShareCard: async () => stub.assembly,
}));
vi.mock("./share/render", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  renderShareCardPng: () => new Uint8Array([137, 80, 78, 71]),
}));
vi.mock("./games/lookup", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  findGameByInviteCode: async (_db: unknown, raw: string) =>
    raw.trim().toUpperCase() === CODE
      ? { gameId: "11111111-2222-3333-4444-555555555555", inviteCode: CODE }
      : null,
}));

const { buildApp } = await import("./app");
const { CARD_WORDS } = await import("./share/cardWords");

const CODE = "ABCD2345";
const TOKEN = "a".repeat(43);
const API = "https://rest.crossy.test";
const INVITE_HOST = "crossy.ing";

/** The invite preview, Pulled out (docs/design/crosstopher/invite/): its words, as a person
 * reads them in a chat. The art carries none of its own. */
const INVITE_PREVIEW = [
  '<meta property="og:title" content="Saved you a seat">',
  '<meta property="og:description" content="A crossword is open on Crossy. Come fill it in.">',
  '<meta property="og:image:alt" content="A wall of white crossword squares, one of them black with two big eyes. Beside it, a gold square is pulled out of the wall toward you, like a chair from a table.">',
];

/** A database whose every query resolves to one active share token; nothing else reads it here. */
function tokenDb(): never {
  const chain: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then")
        return (resolve: (rows: unknown[]) => void) =>
          resolve([{ gameId: "g1" }]);
      return () => chain;
    },
  });
  return chain as never;
}

function assembly(title: string, solverCount: number): ShareAssembly {
  const solo = solverCount === 1;
  return {
    card: {
      rows: 2,
      cols: 2,
      blocks: [],
      ownersByCell: solo
        ? { 0: 0, 1: 0, 2: 0, 3: 0 }
        : { 0: 0, 1: 1, 2: 0, 3: 1 },
      solvers: Array.from({ length: solverCount }, (_, i) => ({
        name: `Solver ${i}`,
        colorLight: "#aa0000",
        colorDark: "#bb0000",
      })),
      stats: {
        activeSeconds: 125,
        sittingCount: 1,
        solverCount,
        squareCount: 4,
      },
      puzzle: { title, author: "Ana" },
      solvedOn: "Jul 17, 2026",
      words: CARD_WORDS,
    },
    sequence: [
      { cell: 0, atSeconds: 0 },
      { cell: 1, atSeconds: 5 },
      { cell: 2, atSeconds: 9 },
      { cell: 3, atSeconds: 20 },
    ],
    solo,
  };
}

async function makeApp() {
  return buildApp({
    db: tokenDb(),
    authPort: await createFakeAuthProvider(),
    sessionWsBase: "wss://session.crossy.test",
    inviteHost: INVITE_HOST,
    webOrigin: "https://crossy.party",
  });
}

/** The 61st request in a minute from one address: the limiter's plain-text 429. */
async function flood(url: string): Promise<Response> {
  const app = await makeApp();
  let last: Response | undefined;
  for (let i = 0; i < 61; i += 1) last = await app.request(url);
  return last!;
}

/** Every page and state a person can open on these routes, by name. */
async function renderAll(): Promise<Map<string, Response>> {
  const app = await makeApp();
  const pages = new Map<string, Response>();
  stub.assembly = assembly("Tuesday Mini", 2);
  pages.set("share", await app.request(`${API}/s/${TOKEN}`));
  stub.assembly = assembly("Tuesday Mini", 1);
  pages.set("share solo", await app.request(`${API}/s/${TOKEN}`));
  pages.set("share 404", await app.request(`${API}/s/not-a-token`));
  pages.set(
    "card 404",
    await app.request(`${API}/s/${TOKEN}/card.png?variant=nope`),
  );
  pages.set("invite /g", await app.request(`${API}/g/${CODE}`));
  pages.set("invite host", await app.request(`https://${INVITE_HOST}/${CODE}`));
  pages.set("share 429", await flood(`${API}/s/not-a-token`));
  pages.set("card 429", await flood(`${API}/s/not-a-token/card.png`));
  pages.set("invite /g 429", await flood(`${API}/g/ZZZZ9999`));
  pages.set("invite host 429", await flood(`https://${INVITE_HOST}/ZZZZ9999`));
  return pages;
}

describe("the public pages read the server copy table", () => {
  it("the share page: site name, description by company, tab title, spoken replay, link", async () => {
    const app = await makeApp();
    stub.assembly = assembly("Tuesday Mini", 2);
    const together = await (await app.request(`${API}/s/${TOKEN}`)).text();
    expect(together).toContain(
      `<meta property="og:site_name" content="${Copy.common.appName}">`,
    );
    expect(together).toContain(
      `<meta property="og:description" content="${Copy.share.page.description({ company: "together" })}">`,
    );
    expect(together).toContain(
      `<title>${Copy.share.page.tabTitle({ title: "Tuesday Mini" })}</title>`,
    );
    expect(together).toContain(
      `aria-label="${Copy.share.page.replay({ title: "Tuesday Mini" })}"`,
    );
    expect(together).toContain(`>${Copy.share.page.openApp}</a>`);
    expect(together).toContain(
      '<meta property="og:image:alt" content="Tuesday Mini, solved on Crossy: the finished grid, each square in the color of whoever filled it. No letters.">',
    );

    stub.assembly = assembly("Tuesday Mini", 1);
    const solo = await (await app.request(`${API}/s/${TOKEN}`)).text();
    expect(solo).toContain(
      `<meta property="og:description" content="${Copy.share.page.description({ company: "solo" })}">`,
    );
  });

  it("a dead share link: the page and the card image say the same thing", async () => {
    const app = await makeApp();
    const page = await app.request(`${API}/s/not-a-token`);
    expect(page.status).toBe(404);
    const html = await page.text();
    expect(html).toContain(`<title>${Copy.common.appName}</title>`);
    expect(html).toContain(`<h1>${Copy.share.page.notFound.title}</h1>`);
    expect(html).toContain(Copy.share.page.notFound.body);
    expect(html).toContain(`>${Copy.share.page.openApp}</a>`);

    const card = await app.request(`${API}/s/not-a-token/card.png`);
    expect(card.status).toBe(404);
    expect(await card.text()).toBe(Copy.share.page.notFound.title);
  });

  it("the invite link's page on the app's own address: preview, heading, the code in bold", async () => {
    const app = await makeApp();
    const html = await (await app.request(`${API}/g/${CODE}`)).text();
    for (const tag of INVITE_PREVIEW) expect(html).toContain(tag);
    expect(html).toContain("<h1>Saved you a seat</h1>");
    expect(html).toContain(
      `<meta property="og:title" content="${Copy.join.link.title}">`,
    );
    expect(html).toContain(
      `<meta property="og:description" content="${Copy.join.link.description}">`,
    );
    expect(html).toContain(
      '<meta property="og:image" content="https://crossy.party/og-invite.png">',
    );
    expect(html).toContain('<meta property="og:image:width" content="1200">');
    expect(html).toContain('<meta property="og:image:height" content="630">');
    expect(html).toContain('property="og:image:alt"');
    expect(html).toContain(
      '<meta name="twitter:card" content="summary_large_image">',
    );
    expect(html).toContain(
      '<meta name="twitter:image" content="https://crossy.party/og-invite.png">',
    );
    expect(html).toContain(`<title>${Copy.join.link.tabTitle}</title>`);
    expect(html).toContain(`<h1>${Copy.join.link.title}</h1>`);
    const [before, after] = Copy.join.link
      .body({ code: "\u0000" })
      .split("\u0000");
    expect(html).toContain(`${before}<strong>${CODE}</strong>${after}`);
  });

  it("the short invite address: the same preview, then the onward link", async () => {
    const app = await makeApp();
    const res = await app.request(`https://${INVITE_HOST}/${CODE}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    for (const tag of INVITE_PREVIEW) expect(html).toContain(tag);
    expect(html).toContain(
      `<meta property="og:title" content="${Copy.join.link.title}">`,
    );
    expect(html).toContain(
      `<meta property="og:description" content="${Copy.join.link.description}">`,
    );
    expect(html).toContain(
      '<meta property="og:image" content="https://crossy.party/og-invite.png">',
    );
    expect(html).toContain('<meta property="og:image:width" content="1200">');
    expect(html).toContain('<meta property="og:image:height" content="630">');
    expect(html).toContain('property="og:image:alt"');
    expect(html).toContain(
      '<meta name="twitter:card" content="summary_large_image">',
    );
    expect(html).toContain(
      '<meta name="twitter:image" content="https://crossy.party/og-invite.png">',
    );
    expect(html).toContain(`<title>${Copy.join.link.tabTitle}</title>`);
    expect(html).toContain(`${Copy.join.link.opening} <a href=`);
    expect(html).toContain(`>${Copy.join.link.continueLink}</a>`);
  });

  it("too many requests: one plain-text line on every public route, status and retry-after unchanged", async () => {
    for (const url of [
      `${API}/s/not-a-token`,
      `${API}/s/not-a-token/card.png`,
      `${API}/g/ZZZZ9999`,
      `https://${INVITE_HOST}/ZZZZ9999`,
    ]) {
      const res = await flood(url);
      expect(res.status, url).toBe(429);
      expect(res.headers.get("retry-after"), url).not.toBeNull();
      expect(await res.text(), url).toBe(Copy.common.page.tooManyRequests);
    }
  });

  it("a hostile title still cannot inject markup: escaped in the tab title, preview, heading and spoken label", async () => {
    const app = await makeApp();
    const hostile = `</title><script>alert(1)</script>"&' <img src=x onerror=alert(2)>`;
    stub.assembly = assembly(hostile, 2);
    const html = await (await app.request(`${API}/s/${TOKEN}`)).text();
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html.match(/<\/title>/g)).toHaveLength(1);
    const safeHtml = escapeHtml(hostile);
    const safeXml = escapeXml(hostile);
    expect(html).toContain(
      `<title>${Copy.share.page.tabTitle({ title: safeHtml })}</title>`,
    );
    expect(html).toContain(`<meta property="og:title" content="${safeHtml}">`);
    expect(html).toContain(`<h1>${safeXml}</h1>`);
    expect(html).toContain(
      `aria-label="${Copy.share.page.replay({ title: safeXml })}"`,
    );
  });
});

/** Fields of a page a person reads: text nodes, the tab title, the text-bearing link-preview tags
 * and spoken labels. Styles, scripts and the board's SVG (no text nodes, INV-6) are left out, as are
 * the inline <a> and <strong> tags, so a sentence with a link or a bold code reads as one piece. */
const TEXT_META = new Set([
  "description",
  "og:site_name",
  "og:title",
  "og:description",
  "og:image:alt",
  "twitter:title",
  "twitter:description",
  "twitter:image:alt",
]);
function readable(html: string): string[] {
  const body = html
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<svg[\s\S]*?<\/svg>/g, "");
  const out: string[] = [];
  for (const m of body.matchAll(
    /<meta (?:property|name)="([^"]+)" content="([^"]*)">/g,
  )) {
    if (TEXT_META.has(m[1]!)) out.push(m[2]!);
  }
  for (const m of body.matchAll(/aria-label="([^"]*)"/g)) out.push(m[1]!);
  const text = body
    .replace(/<\/?(?:a|strong)\b[^>]*>/g, "")
    .replace(/<[^>]+>/g, "\n");
  out.push(...text.split("\n"));
  return out.map((s) => s.trim()).filter((s) => s !== "");
}

describe("nothing on the public pages is worded in code (a pseudo table brackets every catalog string)", () => {
  it("every readable field of every page and state is a catalog string or the puzzle's own title", async () => {
    pseudo.on = true;
    try {
      const pages = await renderAll();
      for (const [name, res] of pages) {
        const type = res.headers.get("content-type") ?? "";
        const body = await res.text();
        const fields = type.startsWith("text/plain") ? [body] : readable(body);
        expect(fields.length, name).toBeGreaterThan(0);
        for (const field of fields) {
          // The puzzle's title is data, shown alone as the preview's title and the heading.
          if (field === "Tuesday Mini") continue;
          expect(field, name).toMatch(/^⟦[\s\S]*⟧$/);
        }
      }
    } finally {
      pseudo.on = false;
    }
  });
});
