// Unified 1200x630 OpenGraph preview template.
//
// Every Crossy link preview — the static brand cards (home, iOS, invite) and the dynamic
// completion share card (`ogCard` in card.ts) — shares one 1200x630 Studio ground grid:
//
//   canvas      1200 x 630  (1.905:1 standard OpenGraph)
//   margin      60px        survives X 2:1 (15px top/bottom trim), Slack/iMessage 16:9
//                           (40px left/right trim), Discord and iMessage rounded corners
//   left stage  510 x 510   x=60..570, y=60..570 — holds either a 3D Crosstopher plate
//                           (brand previews) or the solved crossword mosaic (share card)
//   gutter      56px        x=570..626
//   right col   x=626..1140 Harfang Pro outlined wordmark (never a live font) + Newsreader /
//                           Schibsted Grotesk copy kept inside the 4:3 safe width (x<=1020)
//                           and with the wordmark inside the 1:1 center crop (x<=915).
//   bleed       the plate alone over the whole canvas, no stage and no words (the invite card)
//
// Pure function, zero external imports (share-card-is-standalone). Rasterized hermetically via
// @resvg/resvg-js with the committed OFL TTF faces (Newsreader + Schibsted Grotesk).
import { BRAND, wordmarkSvgAt } from "./brand";
import { mixHex } from "./color";
import { escapeXml } from "./text";
import type { RenderedCard } from "./types";

/** The shared 1200x630 OpenGraph stage geometry used by every preview card. */
export const OG_FRAME = {
  width: 1200,
  height: 630,
  margin: 60,
  stageSize: 510,
  stageRadius: 28,
  gutter: 56,
  textX: 626,
  /** Right edge of the 4:3 center crop (840x630 -> x=180..1020). */
  safeRight4x3: 1020,
  /** Right edge of the 1:1 center crop (630x630 -> x=285..915). */
  safeRight1x1: 915,
} as const;

const F_DISPLAY = "Newsreader, serif";
const F_GROTESK = "'Schibsted Grotesk', sans-serif";

export interface BrandOgCardSpec {
  /** Data URI (`data:image/png;base64,...`) of the 3D brand plate to place in the left stage. */
  readonly plateDataUri: string;
  /** Primary copy lines under the Harfang wordmark, set in Newsreader 500. */
  readonly headlineLines: readonly string[];
  /** Optional secondary lines under the headline, set in Schibsted Grotesk 400. */
  readonly detailLines?: readonly string[];
  /** Optional SVG preserveAspectRatio alignment for the plate (default `"xMidYMid slice"`). */
  readonly plateAlign?: string;
  /**
   * The plate is the whole card, edge to edge: no stage, no wordmark, no words (the invite's
   * Pulled out art, whose preview title says what it means). Its subject must sit in the frame's
   * safe area itself. Headline and detail lines must be empty.
   */
  readonly bleed?: boolean;
}

/**
 * Build one 1200x630 brand preview card SVG on Studio ground (`#F2F1EC`).
 *
 * The wordmark is always Harfang Pro vector outlines from `brand.ts` (never live text).
 * Headline and detail lines use the vendored brand faces (`Newsreader` and `Schibsted Grotesk`),
 * never system serif stand-ins such as Georgia.
 */
export function brandOgCardSvg(spec: BrandOgCardSpec): RenderedCard {
  const {
    width: W,
    height: H,
    margin: M,
    stageSize: S,
    stageRadius: R,
    textX,
  } = OG_FRAME;
  const face = BRAND.studio;
  const ink = BRAND.ink;
  const muted = mixHex(ink, face, 0.38);
  const align = spec.plateAlign ?? "xMidYMid slice";

  if (spec.bleed) {
    if (spec.headlineLines.length > 0 || (spec.detailLines ?? []).length > 0)
      throw new Error(
        "a bleed card carries no words: headline and detail lines must be empty",
      );
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<rect width="${W}" height="${H}" fill="${face}"/>` +
      `<image href="${escapeXml(spec.plateDataUri)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="${escapeXml(align)}"/>` +
      `</svg>`;
    return { svg, width: W, height: H };
  }

  // Typography metrics, vertically centered as one cohesive lockup in the right column.
  // Wordmark at 100px: cap height ~70px, advance ~295px (x=626..921).
  const wordSize = 100;
  const wordCapH = 70;
  const headlineSize = 40;
  const headlineLead = 50;
  const headlineGap = 68;
  const detailSize = 23;
  const detailLead = 32;
  const detailGap = 32;

  const detailLines = spec.detailLines ?? [];
  const headlineBlockH =
    spec.headlineLines.length > 0
      ? headlineGap + (spec.headlineLines.length - 1) * headlineLead + 10
      : 0;
  const detailBlockH =
    detailLines.length > 0
      ? detailGap + (detailLines.length - 1) * detailLead + 18
      : 0;
  const totalH = wordCapH + headlineBlockH + detailBlockH;
  const topY = Math.round((H - totalH) / 2);
  const wordBaseline = topY + wordCapH;

  const word = wordmarkSvgAt(textX, wordBaseline, wordSize, ink);
  const parts: string[] = [];

  // Clipped 3D plate in the left stage, with a whisper-quiet hairline border so light bone
  // cells separate cleanly from Studio paper.
  parts.push(
    `<defs><clipPath id="og-plate-clip"><rect x="${M}" y="${M}" width="${S}" height="${S}" rx="${R}"/></clipPath></defs>`,
    `<image href="${escapeXml(spec.plateDataUri)}" x="${M}" y="${M}" width="${S}" height="${S}" preserveAspectRatio="${escapeXml(align)}" clip-path="url(#og-plate-clip)"/>`,
    `<rect x="${M + 0.5}" y="${M + 0.5}" width="${S - 1}" height="${S - 1}" rx="${R - 0.5}" fill="none" stroke="${ink}" stroke-opacity="0.10" stroke-width="1"/>`,
  );

  // Harfang Pro wordmark outlines.
  parts.push(word.svg);

  // Headline lines in Newsreader 500.
  let y = wordBaseline + headlineGap;
  for (const line of spec.headlineLines) {
    parts.push(
      `<text x="${textX + 2}" y="${y}" font-family="${F_DISPLAY}" font-size="${headlineSize}" font-weight="500" fill="${ink}">${escapeXml(line)}</text>`,
    );
    y += headlineLead;
  }

  // Optional detail lines in Schibsted Grotesk 400.
  if (detailLines.length > 0) {
    y = y - headlineLead + detailGap + detailSize * 0.75;
    for (const line of detailLines) {
      parts.push(
        `<text x="${textX + 2}" y="${Math.round(y)}" font-family="${F_GROTESK}" font-size="${detailSize}" font-weight="400" fill="${muted}">${escapeXml(line)}</text>`,
      );
      y += detailLead;
    }
  }

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${face}"/>` +
    parts.join("") +
    `</svg>`;
  return { svg, width: W, height: H };
}
