---
status: descriptive
verified: b0ff223
---

# App icon source

## iOS: the Disco Grid

The Crossy app icon is a **disco ball whose tiles are a crossword**: crossy.party
as one object. A pendant sphere of glazed bone porcelain tiles on a hairline wire,
the front face reading as a crossword grid, six ink black squares placed with
180-degree symmetry, and one gold cell (the cursor) carrying the only glint. The
tiles carry a small seeded tilt, so the ball has a hand-set, slightly imperfect
character; nothing else is reflected in the glaze.

- light: the ball on the Studio ground `#F2F1EC`
- dark: the same ball on the Observatory ground `#121118`
- tinted: a greyscale render where the gold cell glows as the brightest thing, so
  the user's tint lands on the cursor instead of washing to a middle grey

Rendered, not drawn, so it breaks the flat logo's "no gradients, no bevels" rule
on purpose; it keeps the vocabulary (bone cells, ink blocks, one gold cell). The
rendered gold is `#D9A43A`, brighter than the flat `#978365`, which goes muddy
under light.

Reproduce:

```sh
BLENDER="flatpak run org.blender.Blender" disco/render.sh   # -> light.png, dark.png, tinted.png
```

- `disco/scene.py` builds and renders the ball in Blender 5.3 (Cycles, OptiX GPU).
  Its `--set k=v` parameters are documented in its docstring; `rig=soft` is the
  shipped lighting (lights model the tiles but never appear in reflections).
- `disco/base.args` plus the overrides in `disco/render.sh` are exactly the shipped
  icon's parameters. A rerun reproduces the committed PNGs to within one 8-bit
  level.
- `disco/comp.py` lays each render on its mode's ground token (and, for tinted, a
  soft glow round the gold).
- `disco/render.sh` writes opaque 8-bit RGB PNGs straight into
  `apps/ios/Crossy/Crossy/Assets.xcassets/AppIcon.appiconset` (`OUT=` overrides).

Requires Blender 5.3 with an OptiX-capable GPU and `python3` with numpy and Pillow.
Flatpak Blender cannot see the host's `/tmp`; set `TMPDIR` to a folder under your
home directory when using it.

## Flat crop-medium SVGs

`icon-light.svg` / `icon-dark.svg` are the wordless mark at crop-medium: a
full-bleed 5x5 crossword grid, three ink blocks stepping down the anti-diagonal
to one gold cell, the frame slicing the outer ring mid-cell. They were the iOS
icon before the Disco Grid and remain the flat grid the social card shares
(`apps/web/public/og.py`). `../generate.py` emits them; edit the generator, never
the SVGs.

## Browser extension

`render-extension.sh` rasterizes the favicon's 2x2 reduction into the extension's
manifest icons (`apps/extension/public/icons/`, 16/32/48/128). Requires
`python3` + Pillow and macOS `qlmanage`.
