---
status: descriptive
verified: 8eced56
---

# Social preview (Open Graph) image

`og.png` is the card that renders when a `https://crossy.party` link is shared.
It is Crosstopher in 3D: the share card render, him in his cell watching the gold
cursor beside him, with the bone cells above and below and the page clean on the
right. On that page sits the "Crossy" wordmark (Harfang Pro outlines) over the
landing page's line "Bring a crossword and a few friends." in Georgia, ink `#1D1B18`. One card
for every link; there are no per-room cards.

`index.html` (and `ios.html`) point `og:image` and `twitter:image` at the absolute
`https://crossy.party/og.png` (1200x630). The absolute URL is deliberate: link
unfurlers do not resolve relative paths against the page origin, so the card needs a
fully qualified image URL.

## Reproduce from source

```sh
cd apps/web/public
./og.render.sh        # runs og.py -> og.svg, then sets it over the render -> og.png (1200x630)
```

- The art is `docs/design/logo/app-icon/crosstopher/share-card.png`, a committed
  Blender render with no type. `share-card.sh` beside it reproduces it on the render
  box (Blender 5.3, OptiX GPU; see `docs/design/logo/app-icon/README.md`). Making
  `og.png` from it needs no GPU.
- `og.py` is the source of truth for the type: it sets the wordmark from the
  canonical outlines in `docs/design/logo/wordmark_data.py` (the same ones
  `docs/design/logo/generate.py` uses for the lockups) and the tagline in Georgia,
  which the rasterizer resolves without a font fetch. It writes `og.svg`, the type
  alone as a matte: black on white, the tagline's lighter tone carried as opacity.
- `og.svg` is `og.py`'s output, committed so the vector is diffable.
- `og.render.sh` rasterizes the matte and sets it over the render. The only
  rasterizer on the build machine is macOS `qlmanage`, which renders on opaque white
  and mis-scales a non-square viewBox but renders a **square** one 1:1. So `og.py`
  emits a 1200x1200 square with the type in the top 1200x630 band; the script crops
  that band, reads its darkness as the type's coverage, and paints ink through it
  over the render. The result is opaque RGB, about 380 KB.

Requires macOS `qlmanage` and `python3` + Pillow.

Commit the sources (`og.py`, `og.svg`, `og.render.sh`, the render and
`share-card.sh`), not just `og.png`.
