# Porcelain animals

Standalone Blender 5.3 studies. Copy this directory to a dedicated render
folder on the GPU host. Check the GPU is free before running. From that folder
run the following with Bash, the Blender Flatpak, OptiX and system Python with
Pillow and WebP support.

```sh
OUT="$PWD/OUT" bash "$PWD/render.sh"
```

Default sampling is 128. Set `SAMPLES=32` for a proof. Intermediate PNGs live
in a temporary directory in OUT and are removed on exit. Copy back the four studies
`hedgehog.webp`, `greyhound.webp`, `cat.webp` and `bird.webp` and their four `-arrival.webp` companions. Each 1920 × 960
image has four 480 px squares on the left (bisque, teal, poppy, ochre in
reading order) and a 960 px overhead view on the right. Display the right
half at 180 or 84 px wide for three cells at TV or phone size.

`figures.py` models the animals in cell units. `kiln.py` adapts the reveal
kiln's crowned tile, grain, key and sky. `scene.py` shades the roster colours
directly in Cycles so the figure can cast onto its tile. This approximates the
reveal's separate shade and sheen layers. `pack.py` builds the eight images.
Each 2240 × 960 arrival has a bisque animal in column two of seven on the
night board. The sheet sets the title as live text over columns three to six.
The dog and hedgehog keep their ink noses. All four figures have no eyes.

Before rendering, include the approved board layers with the scripts. From
the repository root, with STAGE set to the directory of staged scripts, run

```sh
mkdir -p "$STAGE/kiln"
cp apps/web/src/demo/reveal/kiln/{bisque,shade,sheen}.webp "$STAGE/kiln/"
```

Alternatively set KILN to the absolute path of that folder on the render
host. The eight neighbours use those stills with the reveal's 75% shade
and full sheen. The centre cell is a fresh render of the same bisque mesh
with the animal casting onto it. Its key uses the kiln direction and size
at reduced power to leave headroom for the higher figure.
