# Porcelain animals: the look (Opus)

A render prototype for the titles reveal's figures: a small porcelain animal that rises out of the deed's
tiles in bisque, takes the person's glaze at the name, and stays standing on its squares at rest. Four
figures prove the look: the hedgehog (the last square), the greyhound (a run), the cat tipping a teacup
(wrote over solved squares) and the bows' bird. Nothing here is app code.

![The four, glazed, on kiln tiles](lineup-glazed.webp)

## The choices

- **One hand.** Every figure is a few swollen parts (spheres, eggs and tapered rods) joined by the same
  soft fillet and cut flat where it stands, built as one signed distance field and meshed in
  `figures.py`. No part is thinner than about a twentieth of a square. Each is sized so that, from
  above, it fills the same box (`SPAN`), so none stands bigger than another.
- **Eyes: kin by material, not by form.** Ink dots fired under the glaze, in Crosstopher's own ink, no
  whites and no catchlight. His bone eyes stay the only face on the board that watches; the animals'
  dots read as figurines' eyes, there in bisque and glazed alike.
- **Camera: the board stays flat, the figure stands up.** The board is seen straight down, as the reveal
  draws it. Each figure is hinged toward the camera at the back of its feet (`--hinge 55`), so from above
  it reads as the animal seen from the front and 35 degrees up, standing on a flat board, like a pop-up.
  Its shadow on the board is cast by an unseen upright copy, through light linking, so it falls as a
  standing figure's would. In an app this is one still per figure and one shadow still, placed over the
  board's squares the way the kiln's tile stills are.
- **Amber is a glaze, not a metal.** The glaze is a dielectric satin over the bisque: its reflections are
  white, never the colour's own; it pools deeper in hollows and thins toward the body's cream on tight
  edges; the key never shows in it. Gold is metal with a glint. `iso-hedgehog-gold` renders the trophy it
  must never be, beside the ochre.

## Rebuild

On the render box (Blender 5.3 with an OptiX GPU, python3 with Pillow):

```sh
BLENDER="flatpak run org.blender.Blender" OUT=/abs/out bash docs/design/titles/animals/opus/render.sh
```

`render.sh` runs every shot through `figures.py` (30 renders, about 50 s each, mostly meshing) and
`post.py` turns them into the sheet's images: transparent figures on their tiles, and a 5 by 4 board patch
at rest composited over a flat board (night and light) at 120, 60 (a TV square at 1080p) and 56 px a
square (a 28 pt phone square at 2x). `SAMPLES` lowers the sample count for a quick look; `RAW` keeps
the 16-bit renders.

One shot by hand:

```sh
blender -b --factory-startup --python-exit-code 1 -P figures.py -- \
  --scene iso --animal cat --finish ochre --px 450 --out /abs/cat.png
```

`--scene iso|board|lineup`, `--animal` (comma list for a lineup), `--finish bisque|teal|poppy|ochre|gold`,
`--palette dark|light` (the identity colours' night-board or light-board variants), `--hinge` degrees.

The images here are a few of the finished set: `lineup-glazed` and `lineup-bisque` (the four at the name and
in the beat), `iso-hedgehog-ochre` beside `iso-hedgehog-gold` (glaze against metal), and `board-cat-dark-big`
(the board at rest, from above).

The tiles, materials, key and world are the kiln's (`apps/web/src/demo/reveal/kiln/tile.py`), with one
change: the key sits further off along the same line, scaled to light the same, so every square of a
wide patch is lit alike.
