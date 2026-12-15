// Repo-wide contract test: every OpenGraph / Twitter link-preview emitter goes through the single
// meta-tag helper (`packages/copy/src/meta.ts`). No static web page may hand-write OG/Twitter tags
// outside its `copy:begin`..`copy:end` generated block, and no server route in `apps/api/src` may
// hand-write `og:` or `twitter:` meta tags instead of calling `renderPreviewMeta`.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { REGION_BEGIN, REGION_END, WEB_PAGES } from "./emit/html";
import { REPO_ROOT } from "./generate";

const OG_OR_TWITTER_TAG = /<meta\b[^>]*(?:property="og:|name="twitter:)/;

function walk(dir: string, predicate: (path: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === "dist") continue;
      out.push(...walk(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function stripGeneratedRegion(html: string): string {
  const lines = html.split("\n");
  const begin = lines.findIndex((l) => l.trim() === REGION_BEGIN);
  const end = lines.findIndex((l, i) => i > begin && l.trim() === REGION_END);
  if (begin === -1 || end === -1) return html;
  return [...lines.slice(0, begin), ...lines.slice(end + 1)].join("\n");
}

describe("every link-preview emitter uses the shared meta-tag helper", () => {
  it("no static web HTML file hand-writes og:* or twitter:* tags outside its generated block", () => {
    const htmlFiles = [
      join(REPO_ROOT, "apps/web/index.html"),
      ...walk(join(REPO_ROOT, "apps/web/public"), (p) => p.endsWith(".html")),
    ];
    expect(htmlFiles.length).toBeGreaterThanOrEqual(5);
    for (const file of htmlFiles) {
      const rel = relative(REPO_ROOT, file);
      const outside = stripGeneratedRegion(readFileSync(file, "utf8"));
      expect(
        outside,
        `${rel} has hand-written og:/twitter: tags outside the generated copy block`,
      ).not.toMatch(OG_OR_TWITTER_TAG);
    }
  });

  it("every public static web page is registered in WEB_PAGES and emits the full preview tag set", () => {
    const previewPages = [
      "apps/web/index.html",
      "apps/web/public/ios.html",
      "apps/web/public/privacy.html",
      "apps/web/public/terms.html",
    ];
    const registered = new Set(Object.values(WEB_PAGES).map((p) => p.path));
    for (const path of previewPages) {
      expect(registered.has(path), `${path} must be in WEB_PAGES`).toBe(true);
      const html = readFileSync(join(REPO_ROOT, path), "utf8");
      for (const required of [
        'property="og:type"',
        'property="og:site_name"',
        'property="og:url"',
        'property="og:title"',
        'property="og:description"',
        'property="og:image"',
        'property="og:image:width"',
        'property="og:image:height"',
        'property="og:image:alt"',
        'name="twitter:card"',
        'name="twitter:title"',
        'name="twitter:description"',
        'name="twitter:image"',
        'name="twitter:image:alt"',
        'name="theme-color"',
        'rel="icon"',
        'rel="apple-touch-icon"',
      ]) {
        expect(html, `${path} missing ${required}`).toContain(required);
      }
    }
  });

  it("the static pages' previews carry the catalog's words, as a person reads them in a chat", () => {
    const pages: Record<string, readonly string[]> = {
      "apps/web/public/ios.html": [
        'content="The Crossy app icon, a black crossword square with two big eyes beside a gold one, next to the words: Crossy. For iPhone. In beta, through TestFlight."',
      ],
      "apps/web/public/privacy.html": [
        'content="What Crossy collects and why: what the app needs to work, and basic stats on how it’s used. No ads, and we never sell your data."',
      ],
      "apps/web/public/terms.html": [
        'content="The rules for using Crossy: play fair, don’t break the app for anyone, and know it’s a small free game, offered as is."',
      ],
    };
    for (const [path, words] of Object.entries(pages)) {
      const html = readFileSync(join(REPO_ROOT, path), "utf8").replace(
        /\s+/g,
        " ",
      );
      for (const w of words) expect(html, path).toContain(w);
    }
  });

  it("the invite preview is a JPEG small enough for every chat to fetch, and no PNG is left behind", () => {
    const pub = join(REPO_ROOT, "apps/web/public");
    const jpg = readFileSync(join(pub, "og-invite.jpg"));
    // The JPEG magic number, and under the 300 KB some previews refuse, with room to spare.
    expect([...jpg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    expect(jpg.length).toBeLessThan(250 * 1024);
    expect(existsSync(join(pub, "og-invite.png"))).toBe(false);
    for (const rel of [
      "apps/api/src/invite-host/routes.ts",
      "apps/api/src/games/unfurl.ts",
    ]) {
      const src = readFileSync(join(REPO_ROOT, rel), "utf8");
      expect(src, rel).toContain("/og-invite.jpg`");
      expect(src, rel).not.toContain("og-invite.png");
    }
  });

  it("no server source file in apps/api/src hand-writes og:* or twitter:* tags", () => {
    const tsFiles = walk(
      join(REPO_ROOT, "apps/api/src"),
      (p) => p.endsWith(".ts") && !p.endsWith(".test.ts"),
    );
    expect(tsFiles.length).toBeGreaterThan(0);
    for (const file of tsFiles) {
      const rel = relative(REPO_ROOT, file);
      const src = readFileSync(file, "utf8");
      expect(
        src,
        `${rel} must emit og:/twitter: tags via @crossy/copy/meta, not inline HTML`,
      ).not.toMatch(OG_OR_TWITTER_TAG);
    }
  });

  it("every API link-preview emitter imports and calls renderPreviewMeta from @crossy/copy/meta", () => {
    const apiEmitters = [
      "apps/api/src/invite-host/routes.ts",
      "apps/api/src/games/unfurl.ts",
      "apps/api/src/share/shell.ts",
    ];
    for (const rel of apiEmitters) {
      const src = readFileSync(join(REPO_ROOT, rel), "utf8");
      expect(src, `${rel} imports @crossy/copy/meta`).toContain(
        "@crossy/copy/meta",
      );
      expect(src, `${rel} calls renderPreviewMeta`).toContain(
        "renderPreviewMeta(",
      );
    }
  });

  it("packages/copy/src/emit/html.ts uses renderPreviewMeta", () => {
    const src = readFileSync(
      join(REPO_ROOT, "packages/copy/src/emit/html.ts"),
      "utf8",
    );
    expect(src).toContain("renderPreviewMeta");
  });
});
