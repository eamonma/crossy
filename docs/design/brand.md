---
status: descriptive
verified: 636a4c4
---

# Brand: Crosstopher and the owner's taste

Read this before any visual, icon, logo, illustration or brand work. It records
what the identity is, the rules the owner approved, and what the owner has said
they liked or disliked, so a new session starts from their taste instead of
rediscovering it.

**The dated log lives in `docs/design/brand-log/`**, one file per owner reaction, so
parallel sessions never edit the same lines. To record a reaction, add
`docs/design/brand-log/YYYY-MM-DD-<slug>.md` with `verdict: liked` or `verdict: rejected`
and the date in its front matter, the title and the owner's words as the body. Do not
append dated entries to this file. The lists below hold only undated, standing taste.

## The identity

**Crosstopher is Crossy's character and the centre of the brand.** He is one of
the crossword's black squares, come alive: a glazed ink tile with two big bone
eyes, sitting in a grid of bone porcelain cells and watching the gold cursor cell
beside him, someone else's move. The owner named him. His design rules, the 15
expressions, how to render him and every round that got him here are in
`docs/design/crosstopher/README.md`; the Blender source is
`docs/design/logo/app-icon/crosstopher/`.

He ships as the iOS app icon (PR #367) and the Android launcher icon, and on the web as the share card (3D,
awake), the signed-out pages' plate (3D, awake; `docs/design/crosstopher/web/scene/`), the
favicon, the header mark and the post-game completion card's lockup (flat, asleep;
`docs/design/logo/`), and live, with drawn eyes, in the board's finish wake
(`docs/design/crosstopher/web/`), and on the party TV as Front row at the lobby and the finish
(3D, his own render; `docs/design/crosstopher/tv/`) with the flat mark between. On iOS he is live on Welcome, the Scene's portrait crop
(`scene-tall`, the web's own plate) behind the Porthole's round window and live to touch, and in
the finish wake
(`apps/ios/Sources/CrossyUI/Crosstopher*.swift`), and as the flat mark in the Live Activity, asleep,
waking for a room's beats (`apps/ios/Crossy/CrossyWidgets/IslandMark.swift`). The
owner would love him everywhere eventually, but rolls him out one real surface at
a time.

On Android he is live on Welcome, the Scene's phone plate (`scene-wide`) across the top, asleep,
waking once to watch the gold seat, the plain wordmark and the tagline under him; and in the finish
wake on the board. The rig, camera, wake chooser and lamp are `apps/android/design/src/main/kotlin/
crossy/design/crosstopher/`, the drawing `apps/android/ui/src/main/kotlin/crossy/ui/Crosstopher*.kt`
and `FinishWakeLayer.kt`, the plates the web's own files in `apps/android/ui/src/main/assets/
crosstopher/`. The header lamp is built and held to the vectors but unplaced: the Android room has
no header mark.

### Rules the owner approved

- **3D where you can see his face, flat below that.** From roughly 64 px up he is
  a render from the icon's own scene, never a redraw. Below it (favicon, web
  header, extension toolbar) he is a flat mark: the tilted ink square in front of
  the gold cell.
- **Asleep where people dwell, awake where people arrive.** Chrome you look at
  while solving carries him asleep, eyes not drawn at small sizes. Surfaces met
  once, where the brand speaks (home-screen icons, the share card, store art),
  carry him awake. A blink on a real event is the only waking in chrome: on the
  web, when another person joins the room, the header mark's eyes open on its flat
  face, blink once and close, about a second (never for you, a reconnect or the
  roster you arrive to; joins close together make one blink); a hover blink is
  unbuilt. On the board he wakes at a finish seen live, holding about seven seconds,
  and at the end of every full watch of the endgame's replay; and at half and three
  quarters of a live fill one black square next to the word just finished glances
  at it for about a second, once per milestone per game. He is one character: a
  glance, a finish wake and a join blink never overlap. The finish always wins,
  cutting a glance or a blink short; between a glance and a blink the later drops.
  While a room reconnects the header mark's gold cell goes grey and he stays asleep
  (2026-12-13). In the iOS Live Activity he sleeps and wakes, eyes only, for a join,
  half, three quarters and the finish of a room the person left (2026-12-14, below).
  Never under Reduce Motion.
- **Real surfaces only.** Put him where Crossy already has a surface. Do not
  invent screens or states to give him somewhere to appear ("let's not get ahead
  of ourselves").
- **One Crosstopher per screen.** No mouth, limbs, speech or letters. Gold is only
  ever the cell he watches.
- **Android gets him in 3D** as adaptive layers; only the themed monochrome layer
  is flat, because the system recolours it.

### Look

- Ink `#17161A` (his glaze), flat ink `#1D1B18`, bone `#EDEAE2`, gold `#D9A43A`
  (the rendered gold; the older flat logo records `#978365`), grounds Studio
  `#F2F1EC` and Observatory `#121118`.
- Light: bone cells, the gold carrying the only glint.
- Dark: **lights off by moonlight**. A cool key on the cells, the gold cell as the
  room's lamp, his eyes the brightest bone.
- Tinted: dark cells, his eyes glowing brightest, so the tint lands on his face.

## What the owner liked

- The 3D aesthetic: porcelain and glaze, rendered with restraint. "Play with
  materials more, and make it less busy."
- A hand-set wobble in the grid: "more character".
- One glint, on the gold only.
- Big, cute eyes. A calm, deep black face.
- The portrait crop: him large, the gold a full-height column beside him.
- Lights-off dark modes.
- The 3D scene set (share card, store hero, the moments sharing one camera):
  "I like this aesthetic."
- Among flat marks: the tilted black and gold square, and the Kanizsa "Four
  Corners".
- The Disco Grid (the previous icon), "especially in 3D".

## What the owner rejected

- Glossy keycap lumps, and anything that reads as a keycap or a die.
- Word tricks, letter puns and letters inside a mark.
- Coloured grid tiles. Excessive glints and sparkle. Square softbox reflections.
- A literal mirror ball. Anything that "kinda looks slop".
- Dark icons that look "unpressable, disabled", and anemic grey tinted versions.
- Sheen across Crosstopher's face.
- An ink-dark dark mode, where the grid goes to ink and only the eyes stay lit.
- Invented screens and states.

## Proposals awaiting the owner

Visual calls made in a build that the owner has not ruled on. Not rulings.

- The camera sheet on iOS (2026-12-15). Join a room and Show on a TV are one sheet: a camera
  window with a mark of four corners that closes into one of the board's black squares and
  draws a check, the code as a row of the board's squares with the person's cursor in their
  own colour, one line of words, no field and no button. It closes itself once a code is
  accepted, and the room says the TV is on its way. Rules in `apps/ios/DESIGN.md` (§4,
  Arrival notes: the camera sheet).
- Pencil on iOS (2026-12-15). On, the pencil key fills with graphite and its pencil turns to
  the square's paper. The cursor's underline is a 2 pt bar across the middle half of the
  square's foot. On a phone narrower than about 390 pt the direction key keeps its arrow and
  drops the word.

## How the owner likes design work run

- Lead with a point of view and named directions; give an honest read, including
  weaknesses, not a neutral survey.
- Go wide first (a breadth round of many concepts), then vary the chosen one along
  separate axes (composition, look), then merge.
- Judge icons at real size: a 60 pt home-screen row and true favicon pixels, not
  only the 1024 render.
- Show work on one review page with sheets in light, dark and tinted.
- Every shipped render is reproducible from committed source and args.
