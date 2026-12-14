---
status: descriptive
verified: 8506b79
---

# Crosstopher on the signed-out pages: the Scene renders

The web's signed-out pages (the landing, the invite, the email link page and the room that won't
open) wear the "Scene" shell: his plate bleeds to the edge, down the left half of a wide window and
across the top of a phone, and the page stands beside it (`apps/web/src/ui/scene/`). The owner's
ruling, 2026-12-13: "scene is best. lets do it sans tilt just eyes". His body never turns; only his
eyes may move. For now he ships as stills with his eyes baked in the `watching` expression; the live
component (`apps/web/src/crosstopher/`) takes the plate over in a follow-up from the eyes=0 plate
sets rendered here, which are already in its format.

## What is rendered

One camera position (the prototype's stub camera: lens 85, frame 3.1, 18 degrees from below, 10 to
the right) seen through two windows, each in light and dark:

| crop   | size      | window                                                             | used                                    |
| ------ | --------- | ------------------------------------------------------------------ | --------------------------------------- |
| `tall` | 2000x2500 | a 2.1 wide window on him: him large, the gold a full-height column | beside the page, from 1024 px landscape |
| `wide` | 2048x1600 | the whole stub frame: him, the gold beside him, bone all round     | across a phone's or tablet's top        |

The tall crop narrows the frame and lengthens the lens by the same factor (3.1 / 2.1), which keeps
the camera where it stood (scene.py puts it `frame / 2 * lens / 18` from its aim), and moves the aim
along the image's horizontal axis to centre him and the gold's near edge. Both keep his pose
(`bx=-0.6 bz=-0.08`, the icon's `roll=-4`).

Per crop and theme, four renders:

- `on`, `gone`: the stills the pages ship. `on` is him beside the lit gold cell; `gone` has no cell
  beside him (the room that won't open).
- `plate`, `plate_gone`: the same two with `eyes=0`, him baked into the room. Since his body never
  moves, the live component needs no `him` layer: it draws only his eyes over the plate, placed by
  the camera in the set's manifest.

The look is exactly the shipped icon's (`docs/design/logo/app-icon/crosstopher/render.sh`), and
dark is its `dark_only`, lights off by moonlight.

## Files

- `render.sh`: the renders (Blender on the render box). `OUT` is required; `ONLY` and `SCALE` make a
  quick framing check.
- `post.py`: raw renders in, two outputs. The stills as WebP at each srcset width (`tall` 1000,
  1400, 2000; `wide` 1024, 1536, 2048) laid on the theme's grout, with `manifest.json`. And the
  eyes=0 renders as plate sets.
- `ARGS.txt`: the last run's exact scene.py command per render, with its time on the RTX 3090.
- `plates/scene-tall/`, `plates/scene-wide/`: the plate sets, in the live component's format
  (`apps/web/src/crosstopher/plates/<name>/`, described in `docs/design/crosstopher/web/README.md`):
  `L_plate`, `L_gone`, `D_plate`, `D_gone` and a `manifest.json` with the set's camera, pose, size
  and `align`. They wait here, outside the component's folder, until a follow-up moves them in and
  hands the plate to `<Crosstopher set="scene-tall">`.
- In the app, `apps/web/public/scene/`: the stills and `manifest.json` (each crop's camera, pose
  and size; every render's scene.py args; the plate's top-edge colour per theme, which the shell
  uses as the phone's theme-color). `apps/web/src/ui/scene/plate.ts` holds the widths and those
  colours; its test checks them, and the plate sets' manifests, against the renders.

## Re-render on the render box

See the `ea-boats` skill for the box. From a scratch copy of the repo's sources:

```sh
B=<ea-boats>/scripts/boats; R=blender-work/crossy-icon/web-scene
git archive origin/main docs/design/logo/app-icon/crosstopher docs/design/crosstopher/web/scene | tar -x -C "$S"
cd "$S" && $B push docs "$R"
$B gpu
$B job crossy-web-scene "$R" 'BLENDER="flatpak run org.blender.Blender" OUT=$PWD/out bash docs/design/crosstopher/web/scene/render.sh'
$B sh "cd $R && python3 docs/design/crosstopher/web/scene/post.py out web plates"
$B pull "$R/web/" apps/web/public/scene
$B pull "$R/plates/" docs/design/crosstopher/web/scene/plates
$B pull "$R/out/ARGS.txt" docs/design/crosstopher/web/scene/
```

16 renders at 200 samples take about 6 minutes (16 to 30 s each). Then update `PLATE_TOP` in
`plate.ts` from the manifest's `themeColor` if the test says it moved.
