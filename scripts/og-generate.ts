// Unified static OpenGraph and touch-icon generator.
//
// Emits every static 1200x630 OpenGraph preview (`og.png`, `og-ios.png`, `og-invite.jpg`) and
// the 180x180 `apple-touch-icon.png` in `apps/web/public/` from one template (`brandOgCardSvg` in
// `@crossy/share-card`, sharing `OG_FRAME` with the dynamic completion share card), one set of
// Harfang Pro wordmark outlines (`@crossy/share-card`), and the committed OFL TTF faces
// (`apps/api/src/share/fonts/`), rasterized hermetically via `@resvg/resvg-js` (`loadSystemFonts:
// false`). No Georgia stand-in, no live Harfang font, no macOS `qlmanage` workaround.
//
// A card whose `outFile` ends in `.jpg` is encoded from resvg's PNG by libjpeg-turbo's `cjpeg`
// (`brew install jpeg-turbo`) at JPEG_QUALITY: the invite's full-bleed render is a photograph, and
// as a PNG it weighed 815 KB, past the 300 KB some chats refuse to fetch.
//
// Usage:
//   npx tsx scripts/og-generate.ts
//   ./apps/web/public/og.render.sh
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  brandOgCardSvg,
  type BrandOgCardSpec,
} from "../packages/share-card/src/index.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const PUBLIC = join(REPO, "apps/web/public");
const FONTS_DIR = join(REPO, "apps/api/src/share/fonts");

// Resolve @resvg/resvg-js from apps/api where it is already installed for server card rendering.
const requireFromApi = createRequire(join(REPO, "apps/api/package.json"));
const { Resvg } = requireFromApi(
  "@resvg/resvg-js",
) as typeof import("@resvg/resvg-js");

const FONT_FILES = [
  "Newsreader-500-normal.ttf",
  "Newsreader-500-italic.ttf",
  "SchibstedGrotesk-400-normal.ttf",
  "SchibstedGrotesk-500-normal.ttf",
  "SchibstedGrotesk-600-normal.ttf",
].map((name) => join(FONTS_DIR, name));

/**
 * Plate slots for each static 1200x630 OpenGraph card (repo-relative paths).
 *
 * `invite` is the invite preview's own art, Pulled out (docs/design/crosstopher/invite/): a
 * 1200x630 render laid on its ground, drawn full bleed with no words.
 */
export const PLATES = {
  home: "apps/web/public/scene/wide-light-on-2048.webp",
  ios: "apps/ios/Crossy/Crossy/Assets.xcassets/AppIcon.appiconset/light.png",
  invite: "docs/design/crosstopher/invite/pulled.png",
} as const;

export interface StaticOgCardDefinition {
  readonly id: keyof typeof PLATES;
  readonly outFile: string;
  readonly plate: string;
  readonly plateAlign?: string;
  readonly headlineLines: readonly string[];
  readonly detailLines?: readonly string[];
  /** The plate is the whole card, with no wordmark and no words (`BrandOgCardSpec.bleed`). */
  readonly bleed?: boolean;
}

export const STATIC_OG_CARDS: readonly StaticOgCardDefinition[] = [
  {
    id: "home",
    outFile: "og.png",
    plate: PLATES.home,
    plateAlign: "xMinYMid slice",
    headlineLines: ["Bring a crossword", "and a few friends."],
  },
  {
    id: "ios",
    outFile: "og-ios.png",
    plate: PLATES.ios,
    headlineLines: ["For iPhone."],
    detailLines: ["In beta, through TestFlight."],
  },
  {
    id: "invite",
    outFile: "og-invite.jpg",
    plate: PLATES.invite,
    // No words: the preview's title, "Saved you a seat", says what the art shows.
    headlineLines: [],
    bleed: true,
  },
];

/** Convert a plate file (PNG or WebP) into a base64 PNG data URI for resvg. */
function plateToPngDataUri(repoRelPath: string): string {
  const abs = join(REPO, repoRelPath);
  const ext = extname(abs).toLowerCase();
  let bytes: Buffer;
  if (ext === ".png") {
    bytes = readFileSync(abs);
  } else if (ext === ".webp") {
    const dir = mkdtempSync(join(tmpdir(), "crossy-og-"));
    try {
      const out = join(dir, "plate.png");
      execFileSync("dwebp", [abs, "-o", out], { stdio: "pipe" });
      bytes = readFileSync(out);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } else {
    throw new Error(`unsupported plate format: ${repoRelPath}`);
  }
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

/** The invite render at 82: 35 KB, no banding in the wall's gradient or the gold's glint. */
export const JPEG_QUALITY = 82;

/** A PNG as a baseline JPEG at JPEG_QUALITY, 4:2:0, Huffman tables optimized. */
function toJpeg(png: Uint8Array): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), "crossy-og-"));
  try {
    const src = join(dir, "card.png");
    const out = join(dir, "card.jpg");
    writeFileSync(src, png);
    execFileSync(
      "cjpeg",
      ["-quality", String(JPEG_QUALITY), "-optimize", "-outfile", out, src],
      { stdio: "pipe" },
    );
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function rasterize(svg: string): Uint8Array {
  const resvg = new Resvg(svg, {
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: "Schibsted Grotesk",
    },
  });
  return resvg.render().asPng();
}

function emitAppleTouchIcon(): void {
  const dataUri = plateToPngDataUri(PLATES.ios);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">` +
    `<image href="${dataUri}" width="180" height="180" preserveAspectRatio="xMidYMid slice"/>` +
    `</svg>`;
  const png = rasterize(svg);
  const out = join(PUBLIC, "apple-touch-icon.png");
  writeFileSync(out, png);
  console.log(
    `wrote apps/web/public/apple-touch-icon.png  180x180  (${png.length} bytes)`,
  );
}

function main(): void {
  for (const card of STATIC_OG_CARDS) {
    const spec: BrandOgCardSpec = {
      plateDataUri: plateToPngDataUri(card.plate),
      headlineLines: card.headlineLines,
      detailLines: card.detailLines,
      plateAlign: card.plateAlign,
      bleed: card.bleed,
    };
    const { svg, width, height } = brandOgCardSvg(spec);
    const png = rasterize(svg);
    const bytes = card.outFile.endsWith(".jpg") ? toJpeg(png) : png;
    const out = join(PUBLIC, card.outFile);
    writeFileSync(out, bytes);
    console.log(
      `wrote apps/web/public/${card.outFile}  ${width}x${height}  (${bytes.length} bytes)`,
    );
  }
  emitAppleTouchIcon();
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  main();
}
