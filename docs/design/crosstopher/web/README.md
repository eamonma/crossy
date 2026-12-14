---
status: descriptive
---

# Crosstopher on the web: plates and their recipe

On the web he is two layers. Under: a static plate, his room (the grid, the gold, the light),
rendered from his own Blender scene. Over: one canvas that draws his body and his eyes in the
same pass. His body is a render too; his eyes are drawn on the page from the scene's own maths
(`eye_fields` in `docs/design/logo/app-icon/crosstopher/scene.py`), so they can blink, follow a
point and move between expressions. The component is `apps/web/src/crosstopher/` (start at
`Crosstopher.tsx`; pages load it through `LazyCrosstopher.tsx`). His bench is `?demo=crosstopher`.

## Plate sets

A plate set is one folder under `apps/web/src/crosstopher/plates/`: its WebPs and a
`manifest.json`. The rig reads the manifest for the camera the pictures were rendered with and
places his eyes from it, so a new crop is a new folder (render it, encode it, write its manifest)
and no code changes. `camera.test.ts` checks every folder: the manifest parses, its `name` is the
folder's, and every file it names is there.

| Set                        | What it is                                                                                                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stub`                     | Next door, Still variant: him in his cell, the gold cell beside him running off the right edge. 1152x900.                                             |
| `tile`                     | A board's black square: him alone, square on, on nothing. 384x384. The finish wake draws it from a 56 px cell.                                        |
| `scene-tall`, `scene-wide` | The signed-out pages' Scene, beside the page and across its top: him baked in, eyes off, so the canvas draws only his eyes. Their recipe is `scene/`. |

The stub's pictures, light (`L_`) and dark (`D_`):

| File        | What it is                                                                       |
| ----------- | -------------------------------------------------------------------------------- |
| `bg_on`     | The room with him hidden, the gold lit; his far shadow baked in. Opaque.         |
| `bg_bright` | The same room with the gold lamp flaring, faded in over `bg_on` (lamp `bright`). |
| `bg_gone`   | The room with no cell next door at all (lamp `gone`).                            |
| `him`       | Him alone, eyes off, straight alpha with his near shadow, cropped to his box.    |
| `him_gone`  | The same beside no cell.                                                         |

The Turning variant's pose frames (210 of them) are not shipped.

### manifest.json

```json
{
  "name": "stub",
  "about": "one line: what the crop is",
  "size": [1152, 900],
  "camera": { "lens": 85, "frame": 3.1, "cam_el": -18, "cam_az": 10 },
  "pose": { "bx": -0.6, "bz": -0.08, "roll": -4 },
  "eyes": { "eye_x": 0.1, "eye_z": 0.16 },
  "him": [37, 170, 661, 729],
  "align": [0.12, 0.5],
  "files": {
    "light": {
      "plate": "L_bg_on.webp",
      "bright": "L_bg_bright.webp",
      "gone": "L_bg_gone.webp",
      "him": "L_him.webp",
      "himGone": "L_him_gone.webp"
    },
    "dark": { "plate": "D_bg_on.webp", "...": "..." }
  }
}
```

| Field    | Required | Meaning                                                                                                                                                                                                                                      |
| -------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`   | yes      | The set's name, the same as its folder: `<Crosstopher set="name">`.                                                                                                                                                                          |
| `about`  | no       | One line on what the crop is.                                                                                                                                                                                                                |
| `size`   | yes      | The render's `--w` and `--h`, in pixels. Box fractions and the camera are read against it.                                                                                                                                                   |
| `camera` | yes      | scene.py's camera args as rendered: `lens` and `frame` (the view's width at the aim point; the sensor fits horizontally), and optionally `cam_el`, `cam_az`, `aim_x`, `aim_y`, `aim_z`, `cam_roll`. Absent ones are scene.py's defaults (0). |
| `pose`   | no       | His pose args as rendered: `bx`, `by`, `bz`, `roll`, `yaw`, `pitch`. Absent ones are scene.py's defaults: 0, but `roll` (his lean) is -4, so a square-on set says `"roll": 0`.                                                               |
| `eyes`   | no       | Where the eyes sit on his face, body units: `eye_x`, `eye_z`, `eye_gap`, `face_y`. Absent, the shipped icon's (0.1, 0.16, 0.54, and his crowned face at -0.345).                                                                             |
| `him`    | no       | His layer's box on the plate in plate pixels, `[x, y, width, height]`: where `him` was cropped from. Absent with a `him` file, the file covers the whole plate.                                                                              |
| `align`  | no       | Where the plate sits when the page's box is another shape, as CSS `object-position` fractions. Default `[0.5, 0.5]`; the stub keeps him on screen with `[0.12, 0.5]`.                                                                        |
| `files`  | yes      | Per theme, `light` and `dark`: `plate` (the opaque room), `bright` and `gone` (the lamp's other rooms), `him` and `himGone` (his layer). Each needs `plate` or `him`.                                                                        |

A set may bake him into `plate` and ship no `him`: the canvas then draws only his eyes, over the
plate. That is the simplest shape for a crop whose body never moves. A set rendered with his eyes
on (`eyes=1`) would show two pairs: render every set with `eyes=0`.

The camera must be the one the render used. Copy the numbers from the render's `--set` args (its
line in that set's ARGS). `camera.test.ts` pins the stub's and tile's projections to the
prototype's, which were checked against renders with eyes on; for a new set, render one frame
with `eyes=1` at the same camera and compare it on the bench before shipping.

## Rendering (on boats)

`render.sh` renders the stub's rooms and his layers and the tile; `post.sh` splits his layer and
encodes the WebPs. `ARGS.txt` is every shipped render's exact args. The render box, its access and
etiquette are in the `ea-boats` skill.

```sh
# from a copy of the repo on boats (rsync it to ~/blender-work/crossy-web/repo)
OUT=~/blender-work/crossy-web/out bash docs/design/crosstopher/web/render.sh
OUT=~/blender-work/crossy-web/out bash docs/design/crosstopher/web/post.sh
# then copy out/final/stub/*.webp and out/final/tile/*.webp into apps/web/src/crosstopher/plates/
```

- `common.sh`: his shipped look, the moonlit dark args and the stub camera, shared by both.
- `comp_rect.py`: lays a render on its grout colour in linear light (the repo's `comp.py` for any
  aspect).
- `post.sh`: his layer's alpha holds a soft far shadow across most of the frame. It is split once:
  the near part, cropped to his box, is `him`; the far part is composited into each room, which
  stays one static picture.

The committed WebPs came from the prototype round with these args; their encoder settings were
not recorded. `post.sh` encodes with `cwebp -q 82 -m 6 -sharp_yuv` (lossy colour, lossless alpha,
as the shipped files are), so a re-render matches them closely, not byte for byte.

## Checks

- `rig.test.ts`: every expression in scene.py's `EXPR`, read from scene.py at test time, draws the
  lids, pupils and catchlights `eye_fields` cuts; blinks and changes of expression never jump.
- `camera.test.ts`: the projection, and every plate set's manifest.
- `vectors.test.ts`: runs `vectors/crosstopher/` (each expression's eyes on a plate at a gaze and
  a blink, the blink and the ease, the finish wake's block, the header lamp), the shared ground
  every platform's port is held to. The vectors were generated here; its header has the command
  to regenerate them after a reviewed change.
- `replayWake.test.ts`: when the replay's wake plays, on a real endgame player: play arriving at
  the finish at any speed, never a scrub, a step or a pause's glide; first watch per game, storage
  denied, the live wake already seen, Reduce Motion.
- `e2e/src/crosstopher.spec.ts`: the finish wake (live and in the replay) and the lamp in a real
  room, and the frame check:
  a pointer sweep over him on the bench, sampling what is on screen each frame, where no frame may
  be brighter than the median by 12 of 255 and his layer never drops out.
