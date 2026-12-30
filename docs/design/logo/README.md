---
status: descriptive
verified: 2dd7c1a
---

# Crossy logo

The identity is Crosstopher, one of the crossword's black squares come alive
(`docs/design/crosstopher/`), drawn two ways by size:

- **3D where you can see his face, roughly 64px and up.** Blender renders: the
  iOS app icon, the Android launcher layers and the web share card
  (`app-icon/crosstopher/`).
- **Below that, a flat mark of him asleep.** His eyes are shut, and shut eyes
  are thinner than a pixel at these sizes, so they are not drawn: a tilted ink
  square in front of the gold cell. This is the web's mark: the favicon and
  the header.

One Crosstopher per screen. Logos carry no glint. The approved rules and the
owner's taste are in `docs/design/brand.md`.

Every SVG here is emitted by `generate.py`. Edit the generator, never the SVGs.
The renders are the exception: Blender scenes with committed args (`app-icon/`).

| file                                          | what                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `asleep/mark-light.svg` / `mark-dark.svg`     | the asleep mark                                                           |
| `asleep/favicon-{16,32}-{light,dark}.svg`     | its 16 and 32px reductions                                                |
| `asleep/lockup-light.svg` / `lockup-dark.svg` | asleep mark, gap, wordmark: the web header                                |
| `wordmark-light.svg` / `wordmark-dark.svg`    | Crossy, Harfang Pro outlines                                              |
| `mark-light.svg` / `mark-dark.svg`            | the grid mark (the web's mark before the asleep mark)                     |
| `lockup-horizontal-*.svg`                     | grid mark, gap, wordmark                                                  |
| `lockup-stacked-*.svg`                        | grid mark above wordmark                                                  |
| `wordmark_data.py`                            | committed Harfang outlines (see below)                                    |
| `exports/`                                    | the brand set for each platform (see Platform exports)                    |
| `app-icon/`                                   | the renders (`crosstopher/`, `disco/`), crop-medium SVGs, extension icons |
| `preview/`                                    | rendered lockups for review                                               |

## The asleep mark

Crosstopher asleep, drawn flat. His body is the icon's ink glaze `#17161A`, a
rounded square leaning 5 degrees, in front of the gold cell `#D9A43A`, which
turns 4 degrees the other way and closes his right side. No eyes, no glint, no
outline, flat fills only.

Dark is moonlight: a lit copy of him in bone sits behind him, raised 5% of his
side and turned a further 1.2 degrees, so one sliver of bone shows along his top
edge. His body goes to `#0C0B10`, a shade under the Observatory ground. The
sliver replaces any outline, at every size.

The geometry is numbers in `generate.py` (`ASLEEP_GOLD`, `ASLEEP_BODY`,
`MOON_LIFT`, `MOON_TURN`), in a 32 box drawn at 24 in the header. The 16 and
32px reductions are the mark unchanged: with no eyes there is nothing to hint.
At 16 the moonlight is about half a pixel and the gold carries the mark.

The web draws it twice:

- favicon: `apps/web/public/favicon.svg`, emitted here. It cannot see the app's
  `data-theme`, so it switches on `prefers-color-scheme`. No ground; the tab is
  the ground.
- header: `AsleepMark` in `apps/web/src/ui/primitives.tsx`, inside `Logo`,
  switching on the app theme. `generate.py` fails if its numbers or fills drift.

The picture of a solved puzzle has the asleep lockup on its record's label
(`apps/api/src/share/record/draw.ts`), from `packages/share-card/src/brand.ts`, copied from
`asleep/lockup-*.svg`; `generate.py` fails if its numbers or fills drift.

The browser extension draws the asleep lockup in its popup and options pages
(`apps/extension/public/*.html`) and the bare mark in the button it adds to a
crossword page (`src/pill/mount.ts`), light and dark by the browser's scheme. The
sign-in callback the web hosts for Safari (`apps/web/public/auth-ext-callback.html`)
draws the mark. All are placed by hand and held by the same drift check.

## The grid mark

The 3x3 heart of the CROSSY crossword: three blocks stepping down the
anti-diagonal to one gold cell, the Y's cell. Grid lines run to the frame so
the puzzle reads as continuing past the crop. Light draws ink on the ground,
open cells transparent; dark is the plate treatment, open cells bone, the gold
cell gold, the ground showing through as blocks and grid lines.

It was the web's mark (header and favicon) until the asleep mark, the post-game
share image's until 2026-12-13, and the browser extension's until 2026-12-28.
Nothing ships it now.

## The wordmark

Crossy in Harfang Pro, normal 600, the brand serif the app already sets.
Typekit text is render-unstable (the kit may not load, the fallback differs),
so the canonical wordmark is outlined to vector paths: `wordmark_data.py`
holds the six glyphs, their advances and GPOS kerning, extracted from the
project's own Adobe Fonts kit by `extract_wordmark.py`. Only outlines are
committed, never a font file. Adobe's font licensing FAQ
(helpx.adobe.com/fonts/using/font-licensing.html) says text that has been
outlined or rasterized "may be reproduced and distributed independent of your
subscription status", which is what lets the apps and images carry the
wordmark. The font itself may not ship anywhere: the Adobe Fonts Product
Specific Terms (October 2024, section 3.4(E)) prohibit embedding, bundling or
distributing it, self-hosting it, and capturing glyphs to distribute as a
font. So the outlines make one word, never a typesetting kit. Rerun the
extractor only if the kit or the face changes. The social preview cards set
these outlines too (`packages/share-card/src/og.ts`, generated by
`scripts/og-generate.ts`).

## The lockup recipe

Horizontal: mark 24, gap 6 to the type origin, Crossy at 18 semibold,
tracking -0.00625em, mark box and text box center-aligned. With Harfang's
metrics (ascent 947, descent 275, upem 1000) the baseline lands 18.048 below
the mark top; the SVGs bake that in. This is exactly what the web renders
live (`Logo` in `apps/web/src/ui/primitives.tsx`, mark 24, gap 6, text 18),
with the asleep mark in the 24 box (`asleep/lockup-*.svg`).

Stacked, asleep (`exports/`): the mark's 32 box drawn at 36 over Crossy at 24,
both centered on their ink, 0.6 of the cap height from the mark's lowest point
to the cap line. Measured on the dark mark, whose moonlight rises above him, so
light and dark share one frame (`STACK_*` in `generate.py`).

Stacked, grid mark: mark 24 centered over the word ink, gap 6 from mark
bottom to the cap line.

## Tokens

| token                     | value                                                          |
| ------------------------- | -------------------------------------------------------------- |
| ink                       | `#1D1B18` (the wordmark, the type)                             |
| glaze                     | `#17161A` (his body; `#0C0B10` in dark)                        |
| bone                      | `#EDEAE2`                                                      |
| gold, Crosstopher         | `#D9A43A` (the icon's gold: the asleep mark, the renders)      |
| gold, grid                | `#978365` (gold-9, the UI token; the grid marks, the Y's cell) |
| Studio ground (light)     | `#F2F1EC`                                                      |
| Observatory ground (dark) | `#121118`                                                      |

Two golds, on purpose for now. `#978365` goes muddy under light, so the renders
moved to `#D9A43A`, and the asleep mark follows them. The app's UI tokens still
carry `#978365`; changing `gold-9` is a separate decision.

No gradients, no bevels, no glint on a mark. One object per mark. The renders
are the exception; they keep the vocabulary (bone cells, an ink square, one
gold cell) in three dimensions.

## Clear space and minimum size

Clear space: a third of the mark on all sides, minimum. The wordmark alone
keeps one x-height (the height of its o, 0.485 of the type size) clear on every
side of its ink. The asleep mark holds down to 16px. From about 64px up, where
his face would show, use a render instead of enlarging the flat mark. Lockups
hold from mark height 20 up; the wordmark alone from 14px type. In-app UI text
near the logo follows the app's own type system; the wordmark is never re-set
in live text outside the web's Adobe Fonts kit. The apps draw the exported
outlines, never a system serif standing in, and so do brand surfaces (store
pages, social cards, print).

## Platform exports

`exports/` holds the brand set as each platform takes it, all emitted by
`generate.py`:

| folder                                   | what                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| `web/crossy-<asset>-{light,dark}.svg`    | plain SVG, `width` and `height` at the nominal size                    |
| `ios/Brand.xcassets/<Asset>.imageset`    | one SVG per appearance (Any, Dark), single scale, Preserve Vector Data |
| `android/drawable{,-night}/crossy_*.xml` | VectorDrawable, light and night                                        |

The assets, each in light and dark:

| asset               | iOS image set            | nominal size  | what                                              |
| ------------------- | ------------------------ | ------------- | ------------------------------------------------- |
| `wordmark`          | `CrossyWordmark`         | 87.35 x 27.42 | Crossy at 30 (Welcome's size), cropped to its ink |
| `mark`              | `CrossyMark`             | 32 x 32       | the asleep mark in its 32 box                     |
| `lockup-horizontal` | `CrossyLockupHorizontal` | 83.04 x 24    | the web header's recipe                           |
| `lockup-stacked`    | `CrossyLockupStacked`    | 69.88 x 60.94 | the stacked recipe above, cropped to its ink      |

Every file is the geometry baked to plain filled paths, one per fill: no
transforms, no CSS, no strokes. That is the subset Xcode's SVG importer,
VectorDrawable and the browser all draw alike. The wordmark is cropped to its
ink, so its baseline sits 0.7 of the type size (the C's top, 700 units) below
its top edge; layouts that match a baseline read it from there.

## Where the brand lives

| surface                         | asset                                                    | source                                                        |
| ------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| web favicon                     | asleep mark, scheme-aware                                | `generate.py` writes `apps/web/public/favicon.svg`            |
| web header                      | asleep mark (`AsleepMark`) and live Harfang via the kit  | JSX by hand, drift-checked by `generate.py`                   |
| web signed-out pages            | the Scene plates, awake; header wordmark in live Harfang | `docs/design/crosstopher/web/scene/` renders                  |
| web board, finish wake          | Crosstopher plates, eyes drawn live                      | `docs/design/crosstopher/web/`                                |
| link previews (`og*.png`)       | Scene / icon plates plus outlined wordmark               | `scripts/og-generate.ts` (`apps/web/public/og.render.sh`)     |
| completion card                 | asleep lockup                                            | `packages/share-card/src/brand.ts`, drift-checked             |
| browser extension, Safari's too | asleep lockup; the mark on the pill                      | HTML and `pill/mount.ts` by hand, drift-checked               |
| extension toolbar, 16 to 48     | asleep mark, its moonlight version                       | `app-icon/render-extension.sh`, from `generate.py`'s geometry |
| extension icon, 128             | Crosstopher, the iOS icon's light render                 | `app-icon/render-extension.sh`                                |
| extension sign-in callback      | asleep mark                                              | `auth-ext-callback.html` by hand, drift-checked               |
| iOS app icon                    | Crosstopher, light, dark, tinted                         | `app-icon/crosstopher/render.sh`                              |
| iOS Welcome, finish wake        | Crosstopher plates                                       | the web's plates, copied                                      |
| Android launcher                | Crosstopher, adaptive layers                             | `app-icon/crosstopher/android.sh`                             |
| Android themed icon             | flat Crosstopher with eyes                               | `ic_launcher_monochrome.xml`, by hand                         |
| Android Welcome, finish wake    | Crosstopher plates                                       | the web's plates, copied                                      |

## One geometry per family

The crossword core (blocks on the anti-diagonal, CROSSY in the open cells, gold
on the Y) is defined once in `generate.py`. Its crops and reductions:

- the grid mark: the 3x3 core, letters retired
- flat crop-medium: a 5x5 grid around the core with letters retired, the frame
  slicing the outer ring mid-cell (`app-icon/icon-*.svg`); the iOS icon until
  the Disco Grid replaced it

The asleep mark is the other family, defined once in `generate.py` and drawn
by the favicon, the header (`AsleepMark`), the extension's icons and `asleep/`.

## Regenerating

```sh
python3 generate.py   # all SVGs, the exports, the web favicon, the drift checks
python3 generate.py --check   # writes nothing; fails if any emitted file is stale (CI runs it)
./render.sh           # the above, then preview PNGs (qlmanage + Pillow)
app-icon/crosstopher/render.sh      # the iOS app icon (Blender 5.3 + GPU; see app-icon/README.md)
pnpm og:gen                         # all static 1200x630 OpenGraph PNGs + apple-touch-icon.png
app-icon/render-extension.sh        # the browser extension's icons (Pillow)
app-icon/crosstopher/android.sh     # the Android launcher layers, every density
```
