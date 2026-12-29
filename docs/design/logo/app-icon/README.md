---
status: descriptive
verified: 2dd7c1a
---

# App icon source

## iOS: Crosstopher

The Crossy app icon is **one of the crossword's black squares, come alive**:
Crosstopher, a glazed ink tile with two big bone enamel eyes, sitting in a grid of
bone porcelain cells and glancing at the gold cursor cell to his right. Someone
else's move, watched. The crop is a close portrait: he fills most of the tile, a
cropped row of bone above him, the gold cursor a full-height column at the right
edge. The cells carry a
small seeded tilt, so the grid looks set by hand. The character itself, his rules
and his expressions are archived in `docs/design/crosstopher/`.

- light: bone cells on bone grout `#D6D2C8`, the gold glazed and carrying the only
  glint. His face is one calm black; the glaze shows only as a thin line along his
  top edge.
- dark: lights off by moonlight. A cool key on cool bone cells, almost no fill, and
  the gold cell lit as the room's lamp, warming his flank and the row below. Grout
  `#0B0A10`. His eyes glow faintly, the brightest bone in the room.
- tinted: a greyscale render with dark cells and his eyes glowing brightest, so the
  user's tint lands on his face instead of washing to a middle grey. Grout `#131313`.

Rendered, not drawn, so it breaks the flat logo's "no gradients, no bevels" rule
on purpose; it keeps the vocabulary (bone cells, an ink square, one gold cell). The
rendered gold is `#D9A43A`, brighter than the flat `#978365`, which goes muddy
under light.

Reproduce:

```sh
BLENDER="flatpak run org.blender.Blender" crosstopher/render.sh   # -> light.png, dark.png, tinted.png
```

- `crosstopher/scene.py` builds and renders him in Blender 5.3 (Cycles, OptiX GPU).
  Its `--set k=v` parameters, and the mode-prefixed `dark:`/`tint:` overrides, are
  documented in its docstring.
- `crosstopher/render.sh` holds exactly the shipped icon's parameters. A rerun
  reproduces the committed dark and tinted PNGs to within one 8-bit level, and
  light to within three on 15 pixels in the grout gaps, a side effect of the brand
  scenes' changes to how `scene.py` builds the grid. `EXTRA="expr=curious"`
  (with `OUT=` set) renders the icon with another expression.
- `crosstopher/comp.py` lays each render on its mode's grout colour, the only place
  the ground shows.
- `crosstopher/render.sh` writes opaque 8-bit RGB PNGs straight into
  `apps/ios/Crossy/Crossy/Assets.xcassets/AppIcon.appiconset` (`OUT=` overrides).
  The tinted scene keeps a trace of warmth, so its PNG is converted to grey on the
  way out.

Requires Blender 5.3 with an OptiX-capable GPU and `python3` with numpy and Pillow.
Flatpak Blender cannot see the host's `/tmp`; set `TMPDIR` to a folder under your
home directory when using it.

## iOS alternate icons: Crosstopher in other rooms

Six alternates sit beside the default, chosen in Settings > App icon. Each is him in a room
of his own, built on the icon's own `scene.py`, so body, glaze, eyes and the gold cell are the
shipped build's:

| Name       | Appiconset          | Room                                                   | Script                   |
| ---------- | ------------------- | ------------------------------------------------------ | ------------------------ |
| Studio     | `AppIcon`           | the default, his grid                                  | `crosstopher/render.sh`  |
| First Snow | `AppIcon-FirstSnow` | his grid out in the cold, snow on every cell, a beanie | `alternates/setting.py`  |
| Orbit      | `AppIcon-Orbit`     | a planet of his own, a bone ring, the gold his moon    | `alternates/setting.py`  |
| Library    | `AppIcon-Library`   | cherry spectacles, a walnut desk, shelves behind       | `alternates/setting.py`  |
| Drift      | `AppIcon-Drift`     | a red scarf, a bank of snow                            | `alternates/drift.py`    |
| Windfall   | `AppIcon-Windfall`  | a maple leaf caught on his corner                      | `alternates/windfall.py` |
| Onsen      | `AppIcon-Onsen`     | a steaming bath, a folded towel, the gold a yuzu       | `alternates/onsen.py`    |

Every alternate has light, dark and tinted, treated as the default is: dark is lights off by
moonlight with the gold cell as the room's lamp, tinted a greyscale render with his eyes the
brightest thing in it.

```sh
BLENDER="flatpak run org.blender.Blender" alternates/render.sh   # -> AppIcon-*.appiconset, then previews
```

- `alternates/render.sh` renders every alternate in every appearance into the app's
  `Assets.xcassets` (`OUT=` overrides; `NAMES=` and `MODES=` narrow it), writes a missing
  `Contents.json` from `alternates/Contents.json`, then runs `previews.py`. A rerun reproduces
  the committed PNGs to within one 8-bit level.
- Three rigs. `setting.py` (First Snow, Orbit, Library) runs `scene.py` with each setting's
  args and adds its props; the grid setting renders on a transparent film and `comp.py` lays it
  on its grout. `studio.py` (Drift, Windfall) runs `scene.py` with the shipped icon's crop and
  dark and tinted args, replacing its fixed OptiX block with a device search, and puts a
  physical backdrop behind him. `crosstopher_base.py` (Onsen) runs `scene.py` through `build()`
  with the shipped body, glaze and eyes, and the room sets its own camera, lights and
  per-appearance materials. Props stay out of the glaze in all three.
- Replacing one room's art touches nothing in code: its three PNGs in its appiconset, then
  `previews.py` (or `NAMES=<id> render.sh`, which does both).
- `alternates/previews.py` makes the selector's pictures: iOS will not give an app its own icon
  sets as images, so every appiconset gets a 540 px light and dark image set,
  `Preview-<set name>`, in `apps/ios/Sources/CrossyUI/Resources/AppIconPreviews.xcassets`.
- The app target sets `ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS`, so every appiconset
  ships as an alternate. A new room is an entry in `AppIconCatalog.all`
  (`apps/ios/Sources/CrossyUI/AppIconCatalog.swift`), its appiconset and preview, and its name
  in `copy/settings.yaml`; `AppIconCatalogTests` fails until all four exist.

## Share card

The web's link preview art is Crosstopher too: the icon's crop widened to
1200x630, light, with the grid ending at the gold so the page on the right holds
the type. `crosstopher/share-card.sh` renders it with the icon's look and the
card's camera into `crosstopher/share-card.png`, the committed source;
`apps/web/public/og.render.sh` sets the type over it (see `og.README.md` there).
The card renders at the brand scenes' `cell_N=72 wall_size=200`, passed
explicitly. A rerun reproduces the committed PNG to within two 8-bit levels.

```sh
BLENDER="flatpak run org.blender.Blender" crosstopher/share-card.sh   # -> crosstopher/share-card.png
```

## Android: Crosstopher in adaptive layers

The launcher icon is the same Crosstopher, rendered from the same scene and look,
as an adaptive icon's two 108dp layers. The camera pulls back (`lens=100`,
`frame=4.1`) so he sits inside the 66dp safe circle on a 7x7 grid that fills the
canvas, the gold cell to his right cropped by the launcher's mask, as on iOS.
Light only: launchers have no dark variant.

- background: the grid and the gold without him. His own cell is a plain bone
  cell, so when parallax slides him a few dp a cell edge shows, never a hole.
- foreground: him and his shadow, straight alpha. The grid is a shadow catcher in
  that render, so the shadow is Cycles' own; `android.py` drops the faint lines
  the catcher prints along the grout gaps and fills the area under him that
  parallax can uncover.
- monochrome (Android 13+ themed icons): `apps/android/app/src/main/res/drawable/ic_launcher_monochrome.xml`,
  a flat vector, not a render, since the system recolours it. His tile with the
  eyes cut out, turned 5 degrees, the gold cell as an outline passing behind him.
  Hand-kept; its geometry is the flat brand set's.

Reproduce:

```sh
BLENDER="flatpak run org.blender.Blender" crosstopher/android.sh   # -> mipmap-*dpi/ic_launcher_{background,foreground}.png
```

- `crosstopher/android.sh` holds the Android parameters: the icon's look verbatim
  from `render.sh`, plus the adaptive crop. It renders four passes at 864 px (the
  background, the foreground, him with the grid held out for his exact alpha, and
  a cells-only mask), lays the background on the grout with `comp.py`, then
  `android.py` builds the foreground and downsamples both to mdpi through xxxhdpi
  (108 to 432 px) in `apps/android/app/src/main/res/mipmap-*` (`OUT=` overrides;
  `EXTRA=` requires `OUT=`).
- A rerun reproduces the committed PNGs to within one 8-bit level.
- `mipmap-anydpi-v26/ic_launcher{,_round}.xml` name the three layers. minSdk is
  29, so there is no legacy raster icon. The splash (`Theme.Crossy.Splash`) shows
  `@mipmap/ic_launcher`, so it shows him too.

Same requirements as iOS: Blender 5.3 with an OptiX GPU, `python3` with numpy and
Pillow, `TMPDIR` under your home directory for flatpak Blender.

## Previous icon: the Disco Grid

`disco/` holds the Disco Grid, the iOS icon from #353 until Crosstopher: a disco
ball whose glazed bone tiles read as a crossword, six ink squares and one gold
cursor. Its source is kept as it shipped. `disco/render.sh` reproduces it but
requires `OUT=`, so it never overwrites the appiconset.

## Flat crop-medium SVGs

`icon-light.svg` / `icon-dark.svg` are the wordless mark at crop-medium: a
full-bleed 5x5 crossword grid, three ink blocks stepping down the anti-diagonal
to one gold cell, the frame slicing the outer ring mid-cell. They were the iOS
icon before the Disco Grid and were the social card's grid until the share card
render. `../generate.py` emits them; edit the generator, never
the SVGs.

## Browser extension

`render-extension.sh` writes the extension's manifest icons
(`apps/extension/public/icons/`), all on a transparent ground:

- 16, 32 and 48: the flat asleep mark, drawn from `generate.py`'s geometry. One PNG
  serves light and dark toolbars, so it is the moonlight version. Judged at true 16
  and 32 px on the toolbar greys of Chrome and Firefox: the plain mark's body sinks
  into a dark bar and leaves only the gold; a bone ground reads on both but shrinks
  him to two thirds and boxes him in; the moonlight edge holds him on dark and
  disappears on light. Firefox's `theme_icons` would only swap the plain mark back in
  on light bars, a difference too small to see at 16, so the manifest does not fork.
- 128: the iOS icon's committed light render (`AppIcon.appiconset/light.png`), as a
  rounded tile at 96 with 16 of clear space, the Chrome Web Store's layout. The
  Safari build carries the same files.

Requires `python3` + Pillow.
