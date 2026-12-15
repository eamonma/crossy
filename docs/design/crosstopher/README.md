---
status: descriptive
verified: 2dd7c1a
---

# Crosstopher

![Crosstopher, the shipped iOS icon in light, dark and tinted, then at 60 pt on home screens](sheets/icon.jpg)

He is one of the crossword's black squares, come alive. Every grid has a few of
them; this one got eyes, and he is watching the gold cursor in the cell next door,
which is someone else's move. That is crossy.party in one character: a crossword
solved together, watched from the next cell.

He is the iOS and Android app icon (`docs/design/logo/app-icon/README.md`). This folder is
his archive, so he can be used again later. Where he may appear, and the owner's
taste log (`docs/design/brand-log/`), are in `docs/design/brand.md`.

## The name

He was "Blok" while he was being designed. The owner named him Crosstopher
partway through the first round, in the same notes that asked for bigger, cuter
eyes.

## Design rules, as built

The shipped parameters are in `docs/design/logo/app-icon/crosstopher/render.sh`;
the scene is `scene.py` beside it, every knob documented in its docstring.

- **Ink glaze, calm face.** His body is ink `#17161A` (`ink`, `ink_rough=0.2`),
  a rounded tile with a rolled edge and a slight crown. The glaze reflects one
  slow sweep and nothing else. His face sees only its low end (`soft_hi=0.1`, held
  past the face's range by `sw_gap=0.1`), so there is no sheen across the face: it
  reads as one deep black.
- **One line of glaze.** The rolled top edge tilts far enough to catch the sweep's
  last step (`soft_hi2=14`, `sw_w2=0.08`): a thin highlight along his top edge.
  That line is what says porcelain; keep it.
- **Bone eyes.** Two bone enamel inlays pressed into the glaze as real recesses,
  radius `eye_r=0.22`, spaced `eye_gap=0.54`, nudged up and toward the gold
  (`eye_x=0.1`, `eye_z=0.16`). The pupils are his own ink showing through
  (`pupil_r=0.74` of the eye) with one bone catchlight each (`hl_r=0.3`). They
  glance just above level at the cursor (`look=5`). Nothing else on the face.
- **One glint, on the gold only.** Lights never appear in reflections. The gold
  cell `#D9A43A` gets a single pin light, linked so only the gold sees it
  (`pin_e`, placed inboard by `cur_gx=-0.5` so the squircle mask never clips it).
  The gold reads at half strength in other reflections (`gold_refl=0.5`), which
  keeps the yellow drop on his corner small.
- **Hand-set, slightly off.** He leans 4 degrees (`roll=-4`) and the bone cells
  each carry a small seeded tilt (`cell_jit=3`, `seed=5`), as if the grid were set
  by hand. Enough to be charming, never a wave.
- **Modes.** Light is bone on bone grout `#D6D2C8`. Dark is lights off by
  moonlight: a cool key (`#A9B8FF`) on cool bone cells (`#B4B8C6`), almost no fill,
  the gold cell lit as the room's lamp, his eyes glowing faintly as the brightest
  bone in the room. Tinted is dark cells and his eyes glowing brightest
  (`tint_eye_emit=2.5`), so a user's tint lands on his face.

## Expressions

![Fifteen expressions, eyes only](sheets/emotions.jpg)

Fifteen expressions, eyes only, each an entry in `EXPR` in `scene.py`, picked
with `expr=NAME`:

| name         | the eyes                                     |
| ------------ | -------------------------------------------- |
| `watching`   | the default: a level glance at the cursor    |
| `curious`    | glancing up and over                         |
| `surprised`  | taller eyes, small centred pupils            |
| `delighted`  | both closed in smiling arcs                  |
| `wink`       | his right eye (our left) a smiling arc       |
| `smug`       | lower lids raised                            |
| `sleepy`     | heavy upper lids, looking down               |
| `asleep`     | both closed, the arcs hanging                |
| `side-eye`   | both lids half shut, a flat sideways look    |
| `thinking`   | looking up and away                          |
| `worried`    | lids tilted up at the middle, looking down   |
| `focused`    | lids tilted down at the middle, looking down |
| `starstruck` | big pupils, a second catchlight              |
| `shy`        | slightly smaller eyes, looking down and away |
| `eye-roll`   | pupils up under the lid                      |

The sheet shows them in the first round's pose (standing on the gold, the
original smaller eyes and older glaze), which is the clearest way to read the
eyes alone. Two ways to render them, both needing `OUT=` so nothing in the repo
is overwritten:

```sh
# the shipped icon, light, dark and tinted, with another expression
EXTRA="expr=curious" OUT=/path/to/out BLENDER="flatpak run org.blender.Blender" \
  docs/design/logo/app-icon/crosstopher/render.sh

# the expressions sheet (NAMES="wink shy" for a subset)
OUT=/path/to/out BLENDER="flatpak run org.blender.Blender" docs/design/crosstopher/emotions.sh
```

`emotions.sh` runs the icon's own `scene.py` with the first round's pose and
reproduces the archived renders. A new expression is a new `EXPR` entry: overrides
for both eyes, then for either eye alone, using the eye knobs in the docstring
(`look`, `lid`, `lid_lo`, `lid_tilt`, `pupil_r`, `kind=arc|sleep|line`, ...).

## How he got here

- `sheets/round1-on-gold.jpg`: the first pick. Standing alone on a gold ground,
  watching. Strongest single tile, but nothing says crossword until you know the
  story.
- `sheets/round1-in-the-grid.jpg`: version C, him in his cell among bone cells
  with the gold cursor next door. Closest to the crossword; this is the one taken
  forward.
- `sheets/round2-glaze.jpg`: C varied on look. Bigger eyes, a deep ink glaze with
  a broad sweep across the face, the first moonlit dark.
- `sheets/round2-portrait.jpg`: C varied on composition. The portrait crop that
  shipped, with an ink-dark grid in dark mode.
- `sheets/icon.jpg` (top of this page): the merge. Portrait's crop, Glaze's eyes,
  no sheen on the face, lights off by moonlight. Shipped.

## What was rejected

The owner's own notes:

- **Sheen across the face.** "The shininess on the face is not good." The glaze
  now lives only in the top-edge line and the rolled edges.
- **The ink-dark dark mode** (the grid gone to ink so only eyes and cursor stay
  lit). "I prefer the lights off look."
- **Small, close-set eyes.** He was asked to be bigger and cuter; the quiet
  version is kept only as the other end of the dial.

Killed in review along the way:

- A looser grid (5x5 or a whole 3x3): he becomes a speck at 60 pt.
- The camera above, showing his top face: a keycap. A pillowed body did the same.
- A gold Crosstopher on dark: he stops being the black square and becomes the
  cursor.
- The gold cursor diagonal or in a far corner: a notification badge.
- A cube or deep body: a die. Leaning back: falling over.
- Lidded or squinting eyes as his resting face: attitude. They live on the
  expressions sheet instead.
- A dark room lit only by the gold: khaki and muddy, the eyes grey.
- Any ground or reflected card visible in the glaze: milky on bone, amber on gold.

## On the web

He is live on the web: his room and body are renders from this scene, his eyes are drawn on the
page from the same `eye_fields` maths, so they blink, follow a point and ease between every
expression above. The component is `apps/web/src/crosstopher/` (`Crosstopher.tsx`, loaded
through `LazyCrosstopher.tsx`); its plate sets, their manifest format and the render recipe are
in `web/README.md`. His bench is `?demo=crosstopher`. Where he appears is in
`docs/design/brand.md`.

## On iOS

The same rig in Swift (`apps/ios/Sources/CrossyUI/Crosstopher*.swift`), held with the web's to
`vectors/crosstopher/`, drawing the web's own plate sets (copied byte for byte into
`Resources/Crosstopher/`; only the sets and pictures iOS draws). He opens Welcome on the Scene's
phone crop (`scene-wide`, as the web's stacked layout wears it), asleep, then wakes and watches
the gold seat, which the manifest's camera places; and he plays the finish wake on the board
(`tile`). The lab `-crosstopherLab asleep|waking|watching|lamp`
holds each moment still for review.

## On Android

The same rig in Kotlin (`apps/android/design/src/main/kotlin/crossy/design/crosstopher/`), held with
the web's to `vectors/crosstopher/`, drawn in Compose (`apps/android/ui/src/main/kotlin/crossy/ui/
CrosstopherView.kt`) over the web's own plate sets, copied byte for byte into `:ui`'s assets. He
opens Welcome on the Scene's phone plate, asleep, then wakes and watches the gold seat; and he plays
the finish wake on the board. The debug bench `CrosstopherLabActivity` holds each moment still
(`--es lab welcome --es moment asleep|waking|watching`, `--es lab wake --es phase waking|look|live`).

## Files

- `web/`: the web plates' recipe (render.sh, post.sh, ARGS.txt) and the plate-set format.
- `tv/`: Front row, the party TV's render at the lobby and the finish (tv.py, render.sh, post.py,
  ARGS.txt).
- `sheets/`: the round sheets above and the expressions sheet, JPEG.
- `emotions.sh`: renders the expressions sheet.
- The scene, compositor and shipped args: `docs/design/logo/app-icon/crosstopher/`.

The rounds were worked on the render box under `~/blender-work/crossy-icon/`
(`blok/`, `blok-look/`, `blok-comp/`, `blok-merge/`), each with its own NOTES and
contact sheets.
