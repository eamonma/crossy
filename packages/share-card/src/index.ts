// @crossy/share-card: the Crossy mark and lockup as outlines, and the template of the brand's own link previews
// (apps/web/public/og.README.md). The picture of a solved puzzle is not here: the server draws it
// (apps/api/src/share/record, design/post-game/SHARE.md). Imports nothing, so any runtime can use it; the
// dependency-cruiser rule share-card-is-standalone enforces it.
export {
  BRAND,
  LOCKUP_BAND,
  LOCKUP_WIDTH,
  lockupSvg,
  wordmarkBandSvg,
} from "./brand";
export { brandOgCardSvg } from "./og";
export type { BrandOgCardSpec, RenderedCard } from "./og";
export { escapeXml } from "./text";
