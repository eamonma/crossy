# Porcelain animals: Fable

A prototype for the titles reveal: a small porcelain animal for every title kind. Each is thrown
from a tile in bisque and glazed at the name. Nothing here is app code and nothing ships.

![All 28 at their names](portrait.webp)

## The 28

| Kind         | Animal         | The joke                                           | Wears              |
| ------------ | -------------- | -------------------------------------------------- | ------------------ |
| sprinter     | hare           | Flat out, forepaws reaching, ears streaming back.  | one                |
| headliner    | peacock        | The whole fan, up, for one long answer.            | one                |
| ice-breaker  | penguin        | The one animal that lives on the ice.              | one                |
| can-opener   | crab           | Two pincers, up and ready.                         | one                |
| saboteur     | cat            | Sat neat, one paw out, mid swipe.                  | one                |
| proofreader  | owl            | Nothing gets past those two round eyes.            | one                |
| referee      | zebra          | The striped shirt. The stripes are bare clay.      | one                |
| house-sitter | hen            | She stayed in and kept the nest warm.              | one                |
| bloodhound   | hound          | Stood over the square it found, ears to its knees. | one                |
| closer       | tortoise       | It gets there last, and it gets there.             | one                |
| safecracker  | squirrel       | It kept at the nut until it gave.                  | one                |
| cavalry      | rocking horse  | It arrives at a gallop, on rockers.                | one                |
| seesaw       | dachshund      | One long dog across a pivot, a person at each end. | shared             |
| pillow-fight | goose          | Wings up, neck out, feathers about to fly.         | shared             |
| jinx         | parrot         | It says what you say, when you say it.             | shared             |
| potluck      | pelican        | Everyone's dish in the one bill.                   | shared             |
| hinge        | butterfly      | Two wings on one body.                             | one                |
| dominoes     | ladybird       | A back full of pips.                               | one                |
| all-hands    | octopus        | Eight of them, every one in.                       | room               |
| hunt         | pig            | Snout out, after the truffle.                      | room               |
| second-wind  | whale          | Up for air, then down again to finish.             | room               |
| slow-cooker  | snail          | Many sittings. It gets there.                      | room, no squares   |
| blitz        | roadrunner     | Mid stride and already past you.                   | room, no squares   |
| rush-hour    | bee            | Busy.                                              | room               |
| wave         | caterpillar    | One after another, down the line.                  | room               |
| slow-burn    | camel          | One sitting, and it stayed sat.                    | room, no squares   |
| full-house   | nest of chicks | Six in the nest, shoulder to shoulder.             | room, no squares   |
| veto         | ram            | Head down. No.                                     | nobody, no squares |

`figures.py` holds all of it: the fields, each kind's class, its eyes and the turn that shows it best.

## The hand

Every figure is one signed distance field: a few swollen eggs and stubs, fused with one soft fillet
and cut flat where it stands. Each fits the tile's own footprint. Little is thinner than 0.08 of a
square. One exaggerated feature carries the read at 28 px. What a figure stands on (a nest, a
perch, rockers, a pivot) is bare clay and part of it.

The glaze is a satin, fired look, built from two numbers on every vertex: the surface's curvature
(pale where the glaze breaks thin on an edge, deep where it pools in a hollow) and where the clay is
left bare (the foot ring, and a figure's own reserve: the penguin's front, the zebra's and the
bee's stripes, the ladybird's pips).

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

## What each class wears, and where it arrives

One rule: an animal wears everyone its title names, in equal bands, and a title with no squares
brings its own tile.

- **One person's** (14 kinds). Made from the last square of the deed. That person's glaze.
- **Two or more people's** (4 kinds). The same, glazed in every named person's colour at once: equal
  bands across the figure, each run a little into the next, as two dips do (`post.bands`). No extra
  still: a band is the figure's mask cut by a gradient.
- **The whole room's, with squares** (5 kinds). Made from the deed's last square. The squares stay
  bisque, as the reveal has them, and the animal alone wears everyone's colours. Two alternatives are
  rendered beside it: staying bisque, and a clear glaze in no one's colour (`post.CLEAR`).
- **The whole room's, with no squares** (4 kinds). A spare tile comes up in the caption band beside
  the title, and the animal is thrown from that. Everyone's colours.
- **Nobody's** (the veto). In the band, like the squareless ones, and it stays bisque.

## At rest

Once the board rests, each animal stands on the free black square nearest its deed, at four fifths
size so it stays inside that square. No letter is hidden. A title with no squares takes the free
black square nearest the middle. A board with no black squares gets a shelf under it
(`stage.rest_board`, `stage.rest_shelf`).

![A night's five titles at rest](rest-tv.webp)

Shared and room titles, glazed in bands:

![Two, two, two, three, four and six people](bands.webp)

## The arrival

`stage.py` draws the reveal's stage flat, from the shipped tile stills and these figure stills, on
the reveal's own curves. Two arrivals:

- **Thrown** (the default). The tile is thrown into the animal as on a wheel: a low pat of clay is
  pulled up into the figure, turning one and a quarter times. Each frame is the field itself on its
  way from pat to figure (`figures.clay`): the figure comes up inside a dome that swells from the
  pat, so every part arrives at its own full thickness and nothing spikes. 30 bisque frames per
  animal; the rise is always colourless, so one sequence serves every colour.
- **Rise.** The animal comes up through the square's face and settles. Stills only, no extra asset.

At the name the glaze runs down the figure: one gradient mask over the glaze layers.

## Cost

Measured on one RTX 3090 for all 28, three Blender processes at once.

| What                                                  | Each kind             | All 28      |
| ----------------------------------------------------- | --------------------- | ----------- |
| Render: stills in two eye looks, and 30 thrown frames | about 36 s, amortised | 16 min 37 s |
| Five stills at 256 px                                 | 22 KB                 | 0.6 MB      |
| Five stills at 512 px                                 | 56 KB                 | 1.6 MB      |
| Thrown: 30 bisque frames at 256 px, one WebP sheet    | 114 KB                | 3.2 MB      |

A phone build carrying every kind's 256 px stills and thrown sheet is about 3.8 MB. The web and the
TV fetch only a night's titles, five at most.

## Rebuild

On a machine where Blender 5.3 sees an OptiX GPU, with python3 (numpy, Pillow) and ffmpeg:

```sh
BLENDER="flatpak run org.blender.Blender" OUT=/abs/out bash docs/design/titles/animals/fable/render.sh
```

`OUT/assets` gets the shippable set by kind (stills at 256 and 512 px with and without eyes, the
thrown sheet, `manifest.json`), `OUT/sheet` the stills and clips, `OUT/stills` the 768 px stills
the sheet is drawn from. `KILN` and `FONTS` default to the repo's own folders; `ONLY="hare owl"`
renders a few. One figure by hand:

```sh
blender -b --factory-startup --python-exit-code 1 -P scene.py -- --animal owl --out /abs/renders --eyes none,dot,kin --seq thrown:30
python3 post.py /abs/renders /abs/stills 768
```

`--eyes` renders a look without eyes, with a dot of ink (the default everywhere here), or with
Crosstopher's own bone eyes.

## Files

- `figures.py`: the 28 fields, the mesher, the glaze numbers, the clay. numpy only.
- `scene.py`: the Blender scene and passes. Materials, key and sky are the tile's.
- `post.py`: renders to stills, the rule for laying them together, the bands, the pack.
- `stage.py`: the reveal's stage in 2D, for the sheet's stills and clips.
- `render.sh`: all of it.
- `demo/`: the penguin's stills at 256 px and the page that glazes it live.
