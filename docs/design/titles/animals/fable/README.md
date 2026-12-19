# Porcelain animals: Fable

A prototype for the titles reveal: a small porcelain animal that arrives with its title. Five of the
28 kinds are modelled. Each is made from the last square of its deed, in bisque, and takes the
person's glaze at the name. Nothing here is app code and nothing ships.

![The five at a TV's square size](glance-tv.webp)

Hare, tortoise, penguin, hen, hound, at 60 px a square. `board-tv.webp` is the whole 15 by 15 at that
size: a test picture with five titles on one board at once, which no reveal shows.

## The five

| Kind         | Animal   | The joke                                                                                                                |
| ------------ | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| sprinter     | hare     | The hare of the fable, ears laid back by its own speed.                                                                 |
| closer       | tortoise | The other half of the fable: it gets there last and wins. Its shell is a pot's lid, because the closer puts the lid on. |
| ice-breaker  | penguin  | The one animal that lives on the ice. Its front is left bare clay.                                                      |
| house-sitter | hen      | A broody hen: she stayed in and kept the nest warm.                                                                     |
| bloodhound   | hound    | The title names its own animal. It sits on the square it found, head low over it.                                       |

All five are titles for one person with squares on the board, so each has a square to rise from and
one colour to take. Ten kinds name the room or no one and take no colour, and five have no squares at
all (`vectors/endgame/titles/`): those need their own answer.

## The hand

`figures.py` holds the rules. Every figure is one signed distance field: a few swollen eggs and
stubs, fused with one soft fillet and cut flat where it stands. Each fits the tile's own footprint.
Nothing is thinner than 0.08 of a square. One exaggerated feature carries the read at 28 px. No
props.

The glaze is a satin, fired look, built from two numbers on every vertex: the surface's curvature
(pale where the glaze breaks thin on an edge, deep where it pools in a hollow) and where the clay is
left bare (the foot ring, and a figure's own reserve).

## How it would ship

The same way the reveal's tile does (`apps/web/src/endgame/titles/kiln/`): Blender renders each
figure once as stills, and the app lays them together and tints them live in any colour.

| Still    | What it is                                                       |
| -------- | ---------------------------------------------------------------- |
| `bisque` | the unglazed figure                                              |
| `mask`   | where the glaze lies                                             |
| `shade`  | how deep the glaze runs: the body's shading, and more in hollows |
| `sheen`  | the satin, and the pale body where the glaze breaks thin         |
| `shadow` | the figure's shadow on the board                                 |

A figure needs one still the tile does not: the mask, because a figure is no rounded square. And its
shading deepens the colour toward a darker glaze of the same hue where the tile's darkens toward
black. A round figure is half in shade, and black under amber reads as mustard.

`demo/index.html` is the whole of it in CSS: five stills, three masked fills, no blend mode, no
canvas. Serve the folder (`python3 -m http.server`) and open it.

The board is seen from straight above, where a figure flattens into a relief. So the figure is drawn
standing, as a pop-up: its camera looks from the front and 34 degrees up, and the still is laid over
the board with its foot on the square. The shadow is rendered from above with the tile's own key.

## The arrival

`stage.py` draws the reveal's stage flat, from the shipped tile stills and these figure stills, on
the reveal's own curves. Two arrivals:

- **Thrown.** The last square's tile is thrown into the animal as on a wheel: a low pat of clay is
  pulled up into the figure, turning one and a quarter times. Each frame is the field itself on its
  way from pat to figure, meshed afresh. Needs 30 bisque frames per animal (`--seq`). The rise is
  always colourless, so one sequence serves every colour.
- **Rise.** The animal comes up through the square's face and settles. Stills only, no extra asset.

At the name the glaze runs down the figure: one gradient mask over the three glaze layers.

![Thrown, at five moments](thrown-film.webp)

In both, the animal is made from the last square of the deed, and that square's tile does not come
back while the card is up. A glazed figure on a glazed tile of its own colour disappears; on the
dark square it came out of, it reads.

## Cost

Measured on one RTX 3090, for these five.

| What                                                | Each animal                                        | All 28                             |
| --------------------------------------------------- | -------------------------------------------------- | ---------------------------------- |
| Render                                              | 16 s for the stills, 65 s more for Thrown's frames | about 8 minutes, or 38 with frames |
| Five stills at 256 px                               | 18 to 27 KB                                        | about 0.6 MB                       |
| Five stills at 512 px                               | 47 to 70 KB                                        | about 1.6 MB                       |
| Thrown's 30 bisque frames at 256 px, one WebP sheet | 90 to 113 KB                                       | about 2.8 MB                       |

## Rebuild

On a machine where Blender 5.3 sees an OptiX GPU, with python3 (numpy, Pillow) and ffmpeg:

```sh
BLENDER="flatpak run org.blender.Blender" OUT=/abs/out bash docs/design/titles/animals/fable/render.sh
```

`OUT/sheet` gets the stills and clips, `OUT/ship` and `OUT/ship-tv` the 256 and 512 px stills an app
would carry, `OUT/stills` the 768 px ones the sheet is drawn from. The whole run takes about five
minutes. `KILN` and `FONTS` default to the repo's own folders. One
figure by hand:

```sh
blender -b --factory-startup --python-exit-code 1 -P scene.py -- --animal hen --out /abs/renders --eyes none,dot,kin
python3 post.py /abs/renders /abs/stills 768
```

`--eyes` renders a look without eyes, with a dot of ink, or with Crosstopher's own bone eyes.

## Files

- `figures.py`: the five fields, the mesher, the glaze numbers. numpy only.
- `scene.py`: the Blender scene and passes. Materials, key and sky are the tile's.
- `post.py`: renders to stills, and the one rule for laying them together.
- `stage.py`: the reveal's stage in 2D, for the sheet's stills and clips.
- `render.sh`: all of it.
- `demo/`: the penguin's stills at 256 px and the page that glazes it live.
