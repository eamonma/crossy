---
status: descriptive
---

# Front row: Crosstopher made for the party TV

The party TV's lobby and finish (`apps/web/src/party/tv/FrontRow.tsx`). He stands alone on the
TV's own night floor in the screen's left column, square on, his eyes turned toward the board in
the middle. The board is his only light: cool bone in the lobby while he watches it, gold at the
finish while his eyes close in arcs. No wall of cells, no gold cell beside him, no picture's edge:
every edge of the still fades into the TV's ground (`#121118`), so on the screen he is in the room,
not in a framed picture. Between the lobby and the finish the TV carries the flat mark instead.

The owner's ruling, 2026-12-15: Front row, a clear favourite from a sheet of three directions. It
replaced the Scene plate the TV wore at the lobby and finish, so the TV has a picture of its own.

Square on, not turned to the board: turned, his depth reads as a keycap (`../README.md`, "What was
rejected"). Square on he is a black square with eyes, as he is everywhere else.

## Files

- `tv.py`: runs the icon's own `scene.py` up to its render (as `../invite/invite.py` does), then
  makes the floor real and matte, adds a dark backdrop for it to mirror, and adds the board's
  light. Options are in its docstring.
- `render.sh`: both phases at both widths, with their args (his look is the shipped icon's, dark
  only), then `post.py`.
- `post.py`: lays each render on the ground, eases its edges into it, writes lossless WebP, then
  reads the file back and fails unless its outermost pixels are the ground exactly.
- `ARGS.txt`: the committed stills' exact args and render times on the RTX 3090.

The stills are `apps/web/src/party/tv/front-row/front-row-{lobby,finish}-{400,800}.webp`. The
column's slot is 25 by 30 TV units: 400x480 at 1080p, 800x960 for a 4K TV.

## The floor's tone

Khronos PBR Neutral subtracts an offset set by the darkest channel, so a near-black emission comes
out bluer than its hex. The floor's `glow` is a linear radiance found by measurement: unlit floor
reads (17,16,24) against the ground's (18,17,24). The moon key and the world's diffuse are off in
this frame (`key_e=0 diff_world=0`); they tinted the floor blue.

## Why lossless

Lossy WebP's YUV rounding moved the ground one level, and on the TV that showed as the picture's
edge. The stills are lossless. `post.py`'s check on the committed renders: the outermost ring is
`#121118` exactly at both widths, and the outer 2% band strays at most 1 level in the lobby and 2 at
the finish.

## Reproduce (on the render box, see the `ea-boats` skill)

```sh
git archive HEAD docs/design/logo/app-icon/crosstopher/scene.py docs/design/crosstopher/tv \
  | tar -x -C "$S"
BLENDER="flatpak run org.blender.Blender" OUT=$PWD/out bash docs/design/crosstopher/tv/render.sh
```

Then copy `out/front-row-*.webp` to `apps/web/src/party/tv/front-row/` and `out/ARGS.txt` here.
All four at 300 samples take about 20 s. `WIDTHS=100 SAMPLES=64` is a framing check.
