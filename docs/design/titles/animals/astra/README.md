# Porcelain animals

Standalone Blender 5.3 studies. Copy this directory to a dedicated render
folder on the GPU host. Check the GPU is free before running. From that folder
run the following with Bash, the Blender Flatpak, OptiX and system Python with
Pillow and WebP support.

```sh
OUT="$PWD/OUT" bash "$PWD/render.sh"
```

Default sampling is 128. Set `SAMPLES=32` for a proof. Intermediate PNGs live
in a temporary directory in OUT and are removed on exit. Copy back only
`hedgehog.webp`, `greyhound.webp`, `cat.webp` and `bird.webp`. Each 1920 × 960
image has four 480 px squares on the left (bisque, teal, poppy, ochre in
reading order) and a 960 px overhead view on the right. Display the right
half at 180 or 84 px wide for three cells at TV or phone size.

`figures.py` models the animals in cell units. `kiln.py` adapts the reveal
kiln's crowned tile, grain, key and sky. `scene.py` shades the roster colours
directly in Cycles so the figure can cast onto its tile. This approximates the
reveal's separate shade and sheen layers. `pack.py` builds the four images.
