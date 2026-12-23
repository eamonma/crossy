// The head a secret link is served with (PROTOCOL.md sections 12d and 12e, "The link"): fixed words and a
// fixed picture, so a chat that draws a preview learns nobody's name, no count and nothing anybody typed,
// and an address that no search engine keeps and no other site is told.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { headOf, LINK_PAGES, withHead } from "../../scripts/linkPages";

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const index = read("index.html");
const TITLES = {
  crew: /og:title" content="You.re invited to a crew on Crossy"/,
  slop: /og:title" content="You.re invited to a crossword on Crossy"/,
};

describe.each(LINK_PAGES)("%s.html, the page behind a link", (name) => {
  const page = withHead(index, headOf(name));

  it("is the index page with another head: one app, one theme boot", () => {
    const outside = (html: string): string =>
      html.replace(/<!-- (copy:begin|What sets)[\s\S]*<!-- copy:end -->/, "");
    expect(outside(page)).toBe(outside(index));
    expect(page.match(/<title>/g)).toHaveLength(1);
    expect(page.match(/property="og:title"/g)).toHaveLength(1);
  });

  it("asks to be indexed by nobody and tells no other site its address", () => {
    expect(page).toContain('<meta name="robots" content="noindex" />');
    expect(page).toContain('<meta name="referrer" content="no-referrer" />');
    expect(index).not.toContain("noindex");
  });

  it("previews in fixed words, and names no address, which would send a reader somewhere else", () => {
    expect(page).toMatch(TITLES[name]);
    expect(page).toContain("https://crossy.party/og-invite.jpg");
    expect(page).not.toContain("og:url");
    expect(page).not.toContain('rel="canonical"');
  });
});

it("refuses an index page with no block to replace", () => {
  expect(() => withHead("<html></html>", headOf("crew"))).toThrow(/copy block/);
});

it("is what nginx serves for every such address, with the same two headers and no line in its log", () => {
  const nginx = read("nginx/default.conf.template");
  const at = nginx.indexOf(`location ~ ^/(${LINK_PAGES.join("|")})/ {`);
  const block = nginx.slice(at, nginx.indexOf("}", at));
  expect(at).toBeGreaterThan(0);
  expect(block).toContain("try_files /$1.html =404;");
  expect(block).toContain('add_header Referrer-Policy "no-referrer";');
  expect(block).toContain('add_header X-Robots-Tag "noindex";');
  expect(block).toContain("access_log off;");
});
