// The head a crew's link is served with (PROTOCOL.md section 12d, "The link"): fixed words and a fixed
// picture, so a chat that draws a preview learns nobody's name and no count, and an address that no
// search engine keeps and no other site is told.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { crewHead, crewPage } from "../../scripts/crewPage";

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const index = read("index.html");
const page = crewPage(index, crewHead());

describe("crew.html, the page behind a crew's link", () => {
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

  it("previews as a chair, and names no address, which would send a reader somewhere else", () => {
    expect(page).toMatch(
      /og:title" content="You.re invited to a crew on Crossy"/,
    );
    expect(page).toContain("https://crossy.party/og-invite.jpg");
    expect(page).not.toContain("og:url");
    expect(page).not.toContain('rel="canonical"');
  });

  it("refuses an index page with no block to replace", () => {
    expect(() => crewPage("<html></html>", crewHead())).toThrow(/copy block/);
  });

  it("is what nginx serves for /crew/, with the same two headers", () => {
    const nginx = read("nginx/default.conf.template");
    const at = nginx.indexOf("location /crew/ {");
    const block = nginx.slice(at, nginx.indexOf("}", at));
    expect(at).toBeGreaterThan(0);
    expect(block).toContain("try_files /crew.html =404;");
    expect(block).toContain('add_header Referrer-Policy "no-referrer";');
    expect(block).toContain('add_header X-Robots-Tag "noindex";');
    expect(block).toContain("access_log off;");
  });
});
