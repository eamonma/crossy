// Unit tests for the shared OpenGraph, Twitter Card, and browser-chrome head helper.
// Every static web page (via packages/copy/src/emit/html.ts) and every server-rendered HTML shell
// (apps/api invite-host, /g/{code}, /s/{token}) renders its link-preview tags through this helper.
import { describe, expect, it } from "vitest";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  renderPreviewMeta,
  renderThemeAndIcons,
  type PreviewMeta,
} from "./meta";

const SAMPLE: PreviewMeta = {
  tabTitle: "Crossy",
  siteName: "Crossy",
  title: "Crossy",
  description: "Bring a crossword and a few friends.",
  url: "https://crossy.party",
  image: {
    url: "https://crossy.party/og.png",
    alt: "Crosstopher watching the gold square next to Crossy.",
  },
};

describe("renderPreviewMeta", () => {
  it("emits the full canonical title, description, OpenGraph, and Twitter tag set in HTML5 format", () => {
    const lines = renderPreviewMeta(SAMPLE);
    expect(lines).toEqual([
      "<title>Crossy</title>",
      '<meta name="description" content="Bring a crossword and a few friends.">',
      '<meta property="og:type" content="website">',
      '<meta property="og:site_name" content="Crossy">',
      '<meta property="og:url" content="https://crossy.party">',
      '<meta property="og:title" content="Crossy">',
      '<meta property="og:description" content="Bring a crossword and a few friends.">',
      '<meta property="og:image" content="https://crossy.party/og.png">',
      `<meta property="og:image:width" content="${OG_IMAGE_WIDTH}">`,
      `<meta property="og:image:height" content="${OG_IMAGE_HEIGHT}">`,
      '<meta property="og:image:alt" content="Crosstopher watching the gold square next to Crossy.">',
      '<meta name="twitter:card" content="summary_large_image">',
      '<meta name="twitter:title" content="Crossy">',
      '<meta name="twitter:description" content="Bring a crossword and a few friends.">',
      '<meta name="twitter:image" content="https://crossy.party/og.png">',
      '<meta name="twitter:image:alt" content="Crosstopher watching the gold square next to Crossy.">',
    ]);
  });

  it("supports Prettier-compatible self-closing output wrapped at 80 columns", () => {
    const lines = renderPreviewMeta(
      {
        ...SAMPLE,
        description:
          "Bring a crossword and a few friends. Upload a puzzle, send the link, and solve it together.",
      },
      { indent: "    ", xmlClose: true, printWidth: 80 },
    );
    expect(lines[0]).toBe("    <title>Crossy</title>");
    expect(lines).toContain(
      '    <meta property="og:type" content="website" />',
    );
    expect(lines).toContain(
      '    <meta property="og:site_name" content="Crossy" />',
    );
    expect(lines.join("\n")).toContain(
      [
        "    <meta",
        '      name="description"',
        '      content="Bring a crossword and a few friends. Upload a puzzle, send the link, and solve it together."',
        "    />",
      ].join("\n"),
    );
  });

  it("escapes hostile markup in every text and attribute position while leaving apostrophes readable", () => {
    const hostile = `</title><script>alert(1)</script> "A&B" 'ok'`;
    const html = renderPreviewMeta({
      ...SAMPLE,
      tabTitle: hostile,
      title: hostile,
      description: hostile,
      image: { url: "https://crossy.party/og.png?a=1&b=2", alt: hostile },
    }).join("\n");
    expect(html).not.toContain("<script>");
    expect(html.match(/<\/title>/g)).toHaveLength(1);
    expect(html).toContain(
      `&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt; &quot;A&amp;B&quot; 'ok'`,
    );
    expect(html).toContain('content="https://crossy.party/og.png?a=1&amp;b=2"');
  });

  it("allows custom dimensions and og:type", () => {
    const lines = renderPreviewMeta({
      ...SAMPLE,
      type: "article",
      image: { ...SAMPLE.image, width: 1080, height: 1080 },
    });
    expect(lines).toContain('<meta property="og:type" content="article">');
    expect(lines).toContain('<meta property="og:image:width" content="1080">');
    expect(lines).toContain('<meta property="og:image:height" content="1080">');
  });
});

describe("renderThemeAndIcons", () => {
  it("emits Studio light and Observatory dark theme-color plus favicon and apple-touch-icon", () => {
    const lines = renderThemeAndIcons();
    expect(lines).toEqual([
      `<meta name="theme-color" content="${THEME_COLOR_LIGHT}" media="(prefers-color-scheme: light)">`,
      `<meta name="theme-color" content="${THEME_COLOR_DARK}" media="(prefers-color-scheme: dark)">`,
      '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    ]);
  });

  it("prefixes icon URLs with iconOrigin and can omit icons when requested", () => {
    const withOrigin = renderThemeAndIcons({
      iconOrigin: "https://crossy.party",
    });
    expect(withOrigin).toContain(
      '<link rel="icon" type="image/svg+xml" href="https://crossy.party/favicon.svg">',
    );
    expect(withOrigin).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="https://crossy.party/apple-touch-icon.png">',
    );

    const themeOnly = renderThemeAndIcons({ icons: false });
    expect(themeOnly).toHaveLength(2);
    expect(themeOnly.join("\n")).not.toContain("favicon");
  });

  it("formats cleanly for Prettier HTML files", () => {
    const lines = renderThemeAndIcons({
      indent: "    ",
      xmlClose: true,
      printWidth: 80,
    });
    expect(lines.join("\n")).toContain('content="#F2F1EC"');
    expect(lines.join("\n")).toContain('content="#121118"');
    expect(lines).toContain(
      '    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
    );
    expect(lines).toContain(
      '    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
  });
});
