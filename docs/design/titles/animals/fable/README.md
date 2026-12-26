# Porcelain animals: Fable

The titles' porcelain animals: a small one for every title kind. Each is thrown from a tile in
bisque and glazed at the name. This folder is their source. The apps ship the stills it renders
(`ship.sh`); nothing here is app code.

![All 28 at their names](portrait.webp)

## The 28

| Kind         | Animal         | The joke                                            | Wears  |
| ------------ | -------------- | --------------------------------------------------- | ------ |
| sprinter     | hare           | Flat out, forepaws reaching, ears streaming back.   | one    |
| headliner    | peacock        | The whole fan, up, for one long answer.             | one    |
| ice-breaker  | penguin        | The one animal that lives on the ice.               | one    |
| can-opener   | crab           | Two pincers, up and ready.                          | one    |
| saboteur     | cat            | Sat neat, one paw out, mid swipe.                   | one    |
| proofreader  | owl            | Nothing gets past those two round eyes.             | one    |
| referee      | zebra          | The striped shirt. The stripes are bare clay.       | one    |
| house-sitter | hen            | She stayed in and kept the nest warm.               | one    |
| bloodhound   | hound          | Nose down to the square it found, tail up.          | one    |
| closer       | tortoise       | It gets there last, and it gets there.              | one    |
| safecracker  | squirrel       | It kept at the nut until it gave.                   | one    |
| cavalry      | rocking horse  | It arrives at a gallop, on rockers.                 | one    |
| seesaw       | dachshund      | One long dog across a pivot, a person at each end.  | shared |
| pillow-fight | goose          | Wings up, neck out, feathers about to fly.          | shared |
| jinx         | parrot         | It says what you say, when you say it.              | shared |
| potluck      | pelican        | Everyone's dish in the one bill.                    | shared |
| hinge        | butterfly      | Two wings on one body.                              | one    |
| dominoes     | ladybird       | A back full of pips.                                | one    |
| all-hands    | octopus        | Eight of them, every one in.                        | room   |
| hunt         | pig            | Snout out, after the truffle.                       | room   |
| second-wind  | whale          | Up for air, then down again to finish.              | room   |
| slow-cooker  | snail          | Many sittings. It gets there.                       | room   |
| blitz        | roadrunner     | Mid stride and already past you.                    | room   |
| rush-hour    | bee            | Busy.                                               | room   |
| wave         | caterpillar    | One after another, down the line: one arch of them. | room   |
| slow-burn    | camel          | One sitting, and it stayed sat.                     | room   |
| full-house   | nest of chicks | Six in the nest, every one looking out.             | room   |
| veto         | ram            | Head down. No.                                      | nobody |

`figures.py` holds all of it: the fields, each kind's class, its eyes and the turn that shows it best.

## The hand

Every figure is one signed distance field: a few swollen eggs and stubs, fused with one soft fillet
and cut flat where it stands. Each fits the tile's own footprint. Little is thinner than 0.08 of a
square. One exaggerated feature carries the read at 28 px. What a figure stands on (a nest, a
perch, rockers, a pivot) is bare clay and part of it.

Three rules came out of looking at every figure at 28 px and at 400 px:

- **Fill the tile.** A figure that is all limbs reads as a spiky star on a phone. Thicken the parts
  and draw them in until the body carries the silhouette.
- **No crease where fields fuse.** A limb through several points eases its bends (`tube`). A part
  drawn once and mirrored stays clear of the midline, or the two halves meet in a seam.
- **A face is two eyes either side of a nose or a beak.** Where a figure has several faces (the
  chicks), each gets its own pair, set by the way it looks.

The glaze is a satin, fired look, built from two numbers on every vertex: the surface's curvature
(pale where the glaze breaks thin on an edge, deep where it pools in a hollow) and where the clay is
left bare (the foot ring, and a figure's own reserve: the penguin's front, the zebra's and the
bee's stripes, the ladybird's pips, the goose's bill, the parrot's beak, the whale's spout).

## How it ships

The same way the reveal's tile does (`apps/web/src/endgame/titles/kiln/`): Blender renders each
figure once as stills, and the app lays them together.

**No animal wears a colour** (owner ruling 2026-12-25, `ENDGAME.md` ruling 57). At the name a clear
glaze runs down it and it is white porcelain. The app lights the bisque up by itself (screened), lays
a third of the shade and all of the sheen over it, and a soft shade close round it so its lit edge
stands off a white board. So the mask no longer ships. The mask, the bands and the deep glaze below
are how `post.py`, `stage.py` and the demo draw the coloured glaze the animals had until then.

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
the board with its foot on the square. The shadow is cast by the tile's own key, so it falls the way
the tiles' shadows do, and is seen by the figure's camera, so it lies under the figure's feet at any
size. An app lays the shadow still with its centre on the foot, so `post.py` moves the foot there.

`ship.sh` lays the packed assets into the web, Android and iOS. The apps read the same file names, pixel sizes, frame and foot.

## What each class wore, and where it arrives

Superseded for the apps, where every animal but the veto's is glazed clear. The rule the pictures here
were drawn by: an animal wears everyone its title names, in equal bands.

- **One person's** (14 kinds). Made from the last square of the deed. That person's glaze.
- **Two or more people's** (4 kinds). The same, glazed in every named person's colour at once: equal
  bands across the figure, each run a little into the next, as two dips do (`post.bands`). No extra
  still: a band is the figure's mask cut by a gradient.
- **The whole room's** (9 kinds). Made from the deed's last square. The squares stay bisque, as the
  reveal has them, and the animal alone wears everyone's colours. Two alternatives are rendered
  beside it: staying bisque, and a clear glaze in no one's colour (`post.CLEAR`).
- **Nobody's** (the veto). It stays bisque.

Every kind has squares on the board. A title that arrives with none brings a spare tile to the
caption band, beside its name, and the animal is thrown from that (`stage.py`'s slow-cooker card
shows it).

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

- **Thrown** (the default). The tile is thrown into the animal as on a wheel, turning one and a
  quarter times. A low pat of clay is pulled up into a mound, taller before it is wider. The figure
  comes up inside the mound swollen, every part fat and run into its neighbours, as a lump is before
  it is worked; then the swelling goes and the parts draw apart (`figures.clay`). No part is ever
  thinner than the figure's own, so nothing spikes, and none arrives cut off from the rest. Once the
  figure is whole its eyes open, so the last frame is the bisque still the app shows next. 30 bisque
  frames per animal; the rise is always colourless, so one sequence serves every colour.
- **Rise.** The animal comes up through the square's face and settles. Stills only, no extra asset.

At the name the glaze runs down the figure: one gradient mask over the glaze layers.

## Cost

Measured on one RTX 3090 for all 28, five Blender processes at once. The thrown frames are most of
it: each is the field meshed afresh.

| What                                                  | Each kind             | All 28      |
| ----------------------------------------------------- | --------------------- | ----------- |
| Render: stills in two eye looks, and 30 thrown frames | about 29 s, amortised | 13 min 29 s |
| Stills at 256 px, with the mask                       | 20 KB                 | 0.6 MB      |
| Stills at 512 px, with the mask                       | 52 KB                 | 1.4 MB      |
| Thrown: 30 bisque frames at 256 px, one WebP sheet    | 119 KB                | 3.2 MB      |

A phone build carrying every kind's 256 px stills and thrown sheet is about 3.8 MB. The web and the
TV fetch only a night's titles, five at most.

## Rebuild

On a machine where Blender 5.3 sees an OptiX GPU, with python3 (numpy, Pillow) and ffmpeg:

```sh
BLENDER="flatpak run org.blender.Blender" OUT=/abs/out bash docs/design/titles/animals/fable/render.sh
bash docs/design/titles/animals/fable/ship.sh /abs/out/assets
```

`OUT/assets` gets the shippable set by kind (stills at 256 and 512 px with and without eyes, the
thrown sheet, `manifest.json`), `OUT/sheet` the stills and clips, `OUT/stills` the 768 px stills
the sheet is drawn from. `KILN` and `FONTS` default to the repo's own folders; `ONLY="hare owl"`
renders a few. `ship.sh` copies the ink-dot look into the three apps and needs only python3. One
figure by hand:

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
- `ship.sh`: the packed assets into the web, Android and iOS, stopping if their manifests are not the render's.
- `demo/`: the penguin's stills at 256 px and the page that glazes it live.
