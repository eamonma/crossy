---
status: descriptive
---

# Social preview (Open Graph) images

Every static Crossy link preview image is a `1200x630` PNG or JPEG generated from one shared template
(`brandOgCardSvg` in `packages/share-card/src/og.ts`), on one `OG_FRAME` grid
(`60px` outer safe margin, `510x510` left stage, `56px` gutter, `x=626` right text column on
Studio `#F2F1EC`). The preview of a solved puzzle is another drawing (`design/post-game/SHARE.md`).

| file                   | URL                                         | plate slot                                                                               |
| ---------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `og.png`               | `https://crossy.party/og.png`               | `PLATES.home` (Scene wide light plate)                                                   |
| `og-ios.png`           | `https://crossy.party/og-ios.png`           | `PLATES.ios` (iOS app icon render)                                                       |
| `og-invite.jpg`        | `https://crossy.party/og-invite.jpg`        | `PLATES.invite` (Pulled out, `docs/design/crosstopher/invite/`, full bleed and wordless) |
| `apple-touch-icon.png` | `https://crossy.party/apple-touch-icon.png` | `180x180` touch icon from `PLATES.ios`                                                   |

## Reproduce from source

```sh
pnpm og:gen
# or from this folder:
./og.render.sh
```

- **Template**: `packages/share-card/src/og.ts` (`brandOgCardSvg` + `OG_FRAME`). Sets the
  canonical Harfang Pro wordmark strictly as vector outlines from `packages/share-card/src/brand.ts`
  (never a live font) and body/headline copy in `Newsreader` and `Schibsted Grotesk` (never a
  system serif stand-in like Georgia).
- **Rasterizer**: `scripts/og-generate.ts` rasterizes through `@resvg/resvg-js` with the
  vendored OFL TTF faces in `apps/api/src/share/fonts/` (`loadSystemFonts: false`), the same
  hermetic pipeline the API uses for `/s/{token}/card.png`.
- **Safe area**: All artwork and copy sit inside the `60px` outer safe margin (surviving X 2:1,
  Slack/iMessage 16:9, and Discord/iMessage rounded corners), with primary text inside the 4:3
  center band and the wordmark inside the 1:1 crop band.
- **The invite card** is the one bleed card: its plate (`docs/design/crosstopher/invite/pulled.png`)
  fills the canvas, with no stage, wordmark or words (`bleed: true`); the preview's title says
  "Saved you a seat". To change the art, rerender it there (its README) and rerun `pnpm og:gen`.
- **JPEG for the invite**: its full-bleed render is photographic, so it ships as a JPEG (quality
  82, about 35 KB) where a PNG weighed 815 KB, past the 300 KB some chats refuse to fetch.
  `og-generate.ts` encodes any `.jpg` card with libjpeg-turbo's `cjpeg`
  (`brew install jpeg-turbo`), as it decodes WebP plates with `dwebp`.
