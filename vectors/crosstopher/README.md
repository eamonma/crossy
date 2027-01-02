---
status: normative
---

# vectors/crosstopher

Crosstopher's eyes and his room behaviours, as numbers every client draws the same way: the
eye rig (each expression's lids, pupil and catchlights at a gaze and a blink), where a plate's
camera puts them, the blink and the ease between faces, the finish wake's and the milestone
glance's choice of block, the beats of both, and the header lamp over a room's connection. His body and rooms are renders; only what is drawn live is
pinned here. The rules he follows (eyes only, never reacting to letters, checks or reveals; Reduce
Motion) are `docs/design/brand.md`; the scene is `docs/design/logo/app-icon/crosstopher/scene.py`.

Precedence when sources disagree: these vectors, then any implementation (CLAUDE.md). They were
generated from the web implementation, `apps/web/src/crosstopher/`, which `rig.test.ts` holds to
scene.py's `EXPR` and `eye_fields` and `camera.test.ts` holds to the renders. A change here is a
reviewed change to how he looks on every platform.

## Layout

```
vectors/
  crosstopher/
    frames.json        a plate's camera and pose -> each eye's frame on the plate
    eyes.json          expression, gaze, blink -> each eye's state, shape and points on the plate
    blink.json         ms into a blink -> how shut
    ease.json          one face to another over frames -> the eye's state
    gaze-toward.json   a point from his face -> a gaze vector
    finish-wake.json   board, final square, live edge -> the block that wakes, or none
    milestone-wake.json  board, live fills -> the glances at half and three quarters
    wake-beats.json    a wake's kind, ms into it -> its phase, face and lift
    lamp-fold.json     a room's sync states -> the lamp at each
    room-lamp.json     sync states and elapsed time -> the lamp, with the grace
    touch-follow.json  a finger, a lift, the gold -> where he looks
    touch-poke.json    taps on him over time -> a blink, a widen, a side-eye
    touch-tilt.json    the phone's tilt -> a gaze offset
    touch-tilt-filter.json  gyro rates over time -> the tilt, recentred and smoothed
```

Each file is a bare JSON array of cases, UTF-8, prettier-formatted, every case with a unique
`name`. A runner MUST fail on a file it does not know.

## Assertion rule

Every `then` is complete: a runner asserts every key it lists and no key may be missing or extra.
Numbers match within **1e-9 absolute** (the files carry twelve decimals); strings, booleans, nulls
and integers in `given` and `when` are exact. Units:

- **Body units** are scene.py's, on his face plane: x to our right, z up, the eye's centre at the
  origin. The shipped eye's radius is 0.22; his half width is 0.66.
- **Plate fractions** are a point on the plate as fractions of its width and height, from its top
  left, y down. A plate is drawn as CSS `object-fit: cover` would, so a point on it maps to the
  screen with one scale and offset.
- **Gaze vectors** are `[x, z]`, each -1..1, x to our right, z up.
- `L` is his right eye, on our left; `R` his left, on our right.

## frames.json

`given.plate` is a plate's geometry, the fields of its `manifest.json` the camera reads (format:
`docs/design/crosstopher/web/README.md`): `size`, `camera`, and optionally `pose` and `eyes`. Absent
camera fields are 0; absent pose fields are 0 but `roll`, which is -4 (his lean); absent `eyes` are
the shipped icon's (`eye_x` 0.1, `eye_z` 0.16, `eye_gap` 0.54, `face_y` -0.345). The string
`"flat"` is no camera: his face square on, filling the box.

`then` is each eye's frame: `o`, its centre, and `ex`, `ez`, where one body unit along his face's x
and z goes, all in plate fractions; `centre`, the point between his eyes; and `span`, his face's
width as a share of the plate's width (how far "far" is for his gaze). A point `(x, z)` on an eye
lands at `o + x * ex + z * ez`.

## eyes.json

`given`: `plate` (as above), `expression` (a scene.py `EXPR` name), `gaze` (a gaze vector, or null
for the expression's own), and `blink` (0..1, how shut a blink is).

The eye at rest is the expression's knobs over the shipped eye, with the gaze pulled toward
`given.gaze` by the expression's follow (1 for `watching`, 0 where the expression owns the eyes; a
shut eye keeps its own). No fixation drift. `then.L` and `then.R` each carry:

- `state`: the eye as the numbers that ease: `gx`, `gz` (gaze), `pr` (pupil radius over the eye's),
  `eh` (height over width), `rk` (size over the shipped eye's), `lid`, `lo` (the share of the
  height each lid covers), `tilt` (degrees, positive tilts the lids down toward the middle), `hl`,
  `hl2`, `hlr` (catchlights and their radius over the pupil's), `shut` (1 when the expression
  closes the eye), `bend` (the closed curve: 1 a smiling arc, -1 a hanging one, 0 a line).
- `shape`, in body units: `r`, `hw`, `hh`; the upper lid's edge `z = zTop + x * slope` and the
  lower's `z = zBot`, the enamel between them; `aperture` (the share open) and `inlay` (whether
  the enamel draws); `pupil` `{x, z, r}`; two `catchlights` `{x, z, r, alpha}` (the second is
  starstruck's); and `closed`, the bone stroke a shut eye becomes: `alpha`, `stroke` (half its
  inked width), `halfWidth`, `zEnd` (its ends' height), `sag` (how far its middle rises), and
  `circle` `{cz, R, half}` (its arc's centre height, radius and half angle) or null for a line.
- `plate`, sampled points in plate fractions: `upperLid` and `lowerLid` at `x = -hw, 0, hw`;
  the `pupil` and `catchlights` centres; and `closed`, five points along the stroke end to end
  (a line from `-halfWidth` to `halfWidth` at `zEnd`, or the arc at angles `-half..half`, a point
  at angle t being `(R sin t, cz + sign(sag) R cos t)`).

Every expression has cases on the stub plate at its own gaze, at `[0.7, 0.1]` (toward the gold),
and at blink 0.5 and 1; the tile and the flat face carry a few more.

## blink.json

`when.t` is ms since a blink began; `then.amount` how shut, 0..1. A blink closes over 70 ms
(smoothstep), holds 34 ms, opens over 130 ms (smoothstep), so it is over at 234 ms.

## ease.json

`given`: `from` and `to` expressions, `side`, `gaze` (as in eyes.json, applied to both faces), and
`timing` (`saccadeMs` for the gaze, `lidsMs` for every other number). `when`: `frames` steps of
`dtMs` each, with `reduce` (Reduce Motion). Each step moves every number exponentially toward the
target, `k = 1 - exp(-dtMs / (timing / 3))`, snapping to the target within 1e-4. A target that
shuts the eye keeps the current gaze, so it opens looking where it last looked. Reduce Motion is
the target at once. `then.state` is the eye after the last step.

## gaze-toward.json

`when`: a point `dx`, `dy` from his face (y down, any unit) and `reach`, how far away in that unit
his eyes reach their stops. `then.gaze`: the gaze vector toward it, never past 0.92 of a stop, so
the pupil keeps a sliver of white; `[0, 0]` at the point itself.

## finish-wake.json

Once per game, on a finish seen live, the black square beside the last square filled opens its
eyes and looks at that square. `given` is a board, `cols`, `rows` and its `blocks` (cell indexes,
row-major). `when`: `bloom` (the live completion edge: false for a room opened finished),
`finalCell` (the square whose `cellSet` finished the board, null when the finish came by
snapshot), `reduce` (Reduce Motion).

`then.wake` is null when he does not wake (no live edge, no final square, Reduce Motion, or no
block). Otherwise `block` is the nearest block by distance between cell centres, ties going to the
block in the square's own row, then the one on its left, then the lower index; `cell` is the final
square; `gaze` is `gaze-toward` from the block to the square, in cells, with a reach of 1.2.

## milestone-wake.json

At half and at three quarters of a game's live fill, one black square next to the word just
finished opens its eyes, glances at that word and closes: once per milestone per game in a device
session, never under Reduce Motion, never in the replay. `given`: a board (`cols`, `rows`,
`blocks`), `filled`, the squares holding a letter when the room was found, and `spent`, the
milestones already played for this game this session. `when`: `steps`, the live fills in order,
each a square and whether it now holds a letter (`filled: false` is an erase); `reduce`.

- The fill is the share of the board's open squares holding a letter. A milestone `p` (0.5, 0.75)
  is reached at `ceil(p * open)` squares, and crossed by the step that takes the count from below
  that to at or above it. A room found past a milestone never crosses it.
- A word is a maximal run of open squares along a row (across) or a column (down), two or more
  long. A step finishes a word when it fills a square of the word that was empty and every square
  of the word now holds a letter.
- A crossed milestone glances at the word its step finishes; when that step finishes none, it
  waits for the next step that finishes a word. A step finishing an across and a down word takes
  the across. Milestones crossed and not yet played when a word finishes all play as one glance,
  named by the highest. Each is spent when it plays, or when its word finishes under Reduce Motion.
- The step that fills the board's last open square is the finish: it glances at nothing, and any
  milestone still waiting is spent without a glance. The finish wake (`finish-wake.json`) is that
  moment's.
- The block is the one nearest the word: the least distance between cell centres from the block to
  any square of the word, ties going to a block in the word's own line (its row across, its column
  down), then to the lower index. No block, no glance.

`then.beats` lists each glance: `step` (its index in `steps`), `milestone` (the highest it plays),
`block`, `word` (`direction` and its `cells` in reading order) and `gaze`, `gaze-toward` from the
block to the middle of the word (the mean of its squares' centres), in cells, with a reach of 1.2.

## wake-beats.json

The beats both board wakes play, in ms from their start: he lifts out of his cell at 50 ms (a 240
ms ease, as he settles), one eye opens (`waking`), he looks (`watching`, at the square or the word),
his eyes close (`asleep`), he settles back into his cell, and the layer is gone at `done`.
`given.kind` is `finish` (awake about seven seconds, never under six or over eight) or `milestone` (the
glance, about a second). `when.t` is ms from the start; `then`: `phase` (`enter`, `waking`, `look`,
`close`, `leave`), `expression`, `lifted` (whether he stands out of his cell) and `done`.

| kind      | waking | look | close | leave | done |
| --------- | ------ | ---- | ----- | ----- | ---- |
| finish    | 300    | 720  | 7300  | 7650  | 7950 |
| milestone | 120    | 300  | 650   | 700   | 1000 |

He is one character: a glance, a finish wake and the header's join blink never play at once on a
screen, ranked finish over glance over blink. A finish that arrives while a glance or a blink is up
cuts it short and plays in full; a glance or a blink that would land during a finish is dropped;
between a glance and a blink the later one drops. That is a client's arbitration, not pinned here.

## lamp-fold.json and room-lamp.json

The header mark's gold cell is the room's lamp: grey (`out`) while a room this screen has seen live
is reconnecting, `lit` otherwise, never out on the first connect. Sync states are the web store's:
`connecting` (before the first snapshot), `live`, `resyncing` (catching up over a live socket),
`reconnecting` (the socket is down). A client maps its own connection states onto these.

`lamp-fold.json`: `when.syncs` is the room's states in order, from a fresh screen; `then.lamps` the
lamp the fold gives at each, with no grace.

`room-lamp.json` adds the grace a client shows: a drop shorter than `given.graceMs` never reaches
the lamp. `when` is a list of steps: `{ "sync": state }`, `{ "advanceMs": n }` (time passes), or
`{ "leave": true }` (the room is left: lit, and the next room starts from its own first connect).
`then.lamps` is the lamp after each step, and `then.notified` the changes a subscriber hears, in
order. Any state that folds to lit relights at once and cancels the grace; a reconnecting while
the grace runs does not restart it.

## Who reads it

- Web: `apps/web/src/crosstopher/vectors.test.ts` runs every case against the rig, camera, chooser,
  milestone watch, beats and lamp, and is how these files are regenerated (its header has the
  command; `milestone-wake.json` and `wake-beats.json` were written by hand, so regeneration keeps
  their inputs and rewrites only their `then`).
- iOS: `apps/ios/Tests/CrossyUITests/CrosstopherVectorTests.swift` runs every case against
  `CrosstopherRig`, `CrosstopherCamera`, `FinishWakeChooser`, `MilestoneWatch`, `FinishWakeBeats`
  and `RoomLamp` (CrossyUI), in the `swift test` job.
- Android: `apps/android/design/src/test/kotlin/crossy/design/crosstopher/CrosstopherVectorTests.kt`
  runs every case against `CrosstopherRig`, `CrosstopherCamera`, `FinishWakeChooser`,
  `FinishWakeBeats` and `RoomLamp` (`:design`, JVM-pure), in the kotlin vector runner job
  (`android.yml`). It knows `milestone-wake.json` and waits to execute it until Android glances.

## touch-follow.json, touch-poke.json, touch-tilt.json, touch-tilt-filter.json

Crosstopher on touch, the owner's ruling of 2026-12-14 (`docs/design/brand.md`): his eyes follow a
finger anywhere on the screen, a tap on him gets eyes only, the phone's tilt drifts his gaze. A
finger beats tilt; a poke wins over both; his body never moves. Every case's `given` is the tuning
it runs at; the cases named "shipped tuning" carry the shipped numbers, so these files pin them.

`touch-follow.json`: `given.reach` (face widths at which his eyes reach their stops) and
`given.returnSec` (how long he keeps looking where a finger lifted). `when`: `span`, his face's
width in points; `gold`, the cell he watches, and `finger`, a finger or null, each `[dx, dy]` from
his face in points (y down); `liftedSec`, seconds since a finger lifted, or null; `held`, the gaze
the finger last gave; `reduce` (Reduce Motion: no following). `then.gaze` is `gaze-toward` the
finger at a reach of `reach * span`, else `held` while `liftedSec < returnSec`, else toward the gold.

`touch-poke.json`: `given`: `streakSec` (pokes this close or closer are in a row), `sideEyeAfter`
(the poke in a row that earns a side-eye), `widenSec` and `sideEyeSec` (how long each holds).
`when`: `pokes`, the times of taps on him in seconds; `at`, times after the last poke to sample;
`reduce`. `then.pokes` is each poke's outcome: the first in a row a `blink` (none under Reduce
Motion), the second a `surprised` widen, the `sideEyeAfter`-th and on a `side-eye`.
`then.expressions` is the expression a poke holds at each sample, null once he has settled back.

`touch-tilt.json`: `given`: `gain`, `travel` (the gaze at full tilt, in stops), `fullDeg` (the tilt
that reaches it), `curve` (the response's exponent) and `deadDeg` (tremor that moves nothing).
`when.angle` is a tilt already in gaze axes, `[x, z]` radians. `then.gaze` keeps its direction at a
length of `min(1, travel * gain) * u ^ curve`, `u = clamp((degrees - deadDeg) / (fullDeg -
deadDeg), 0, 1)`.

`touch-tilt-filter.json` adds time. `given` adds `smoothSec` and `recentreSec`. `when`: `dt`, and
`steps`, runs of `{ rate, yield, times }`: `rate` the gyro's `[x, y]` in rad/s (x about the
screen's right axis, y about its up axis), `yield` 0..1 how far a finger has silenced tilt. Each
step adds `rate * dt` to the angle, leaks it by `exp(-dt / recentreSec)` (a held angle becomes the
new level), takes the response of `[-angle.y, angle.x]` (the top toward you looks up; the right edge
away looks left) scaled by `1 - yield`, and eases the gaze toward it by `1 - exp(-dt /
smoothSec)`, snapping to `[0, 0]` under 1e-7 when the response is nothing. `then`: the `angle`
(pitch, roll) and the `gaze` after the last step.

iOS executes these four (`CrosstopherVectorTests.swift`). The web and Android runners know them and
wait to execute them until those clients take the touch model.
