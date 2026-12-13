---
status: descriptive
verified: 636a4c4
---

# Brand: Crosstopher and the owner's taste

Read this before any visual, icon, logo, illustration or brand work. It records
what the identity is, the rules the owner approved, and everything the owner has
said they liked or disliked, so a new session starts from their taste instead of
rediscovering it.

## The identity

**Crosstopher is Crossy's character and the centre of the brand.** He is one of
the crossword's black squares, come alive: a glazed ink tile with two big bone
eyes, sitting in a grid of bone porcelain cells and watching the gold cursor cell
beside him, someone else's move. The owner named him. His design rules, the 15
expressions, how to render him and every round that got him here are in
`docs/design/crosstopher/README.md`; the Blender source is
`docs/design/logo/app-icon/crosstopher/`.

He ships as the iOS app icon (PR #367) and the Android launcher icon, and on the web as the share card (3D,
awake) and the favicon and header mark (flat, asleep; `docs/design/logo/`). The
owner would love him everywhere eventually, but rolls him out one real surface at
a time.

### Rules the owner approved

- **3D where you can see his face, flat below that.** From roughly 64 px up he is
  a render from the icon's own scene, never a redraw. Below it (favicon, web
  header, extension toolbar) he is a flat mark: the tilted ink square in front of
  the gold cell.
- **Asleep where people dwell, awake where people arrive.** Chrome you look at
  while solving carries him asleep, eyes not drawn at small sizes. Surfaces met
  once, where the brand speaks (home-screen icons, the share card, store art),
  carry him awake. A blink on a real event (a friend joins, a hover) is the only
  waking in chrome, and it is unbuilt.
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
- Post-game (endgame prototype, 2026-12-10): replay as the centre of the screen, as a
  play-by-play whose pacing follows the content. The per-word instant replay is a
  "great concept", as a detail opened from a word and not as the main thing.
- Endgame on iOS (prototype on the phone, 2026-12-12), chosen to ship:
  - **Paper**: the record printed on the room's own ground with no card, one of the
    board's column lines carried down the page as the margin, glass only where the hand
    holds.
  - **The clue as the title** of a word's view, with "25 Across" as a small label above
    it.
  - **One type scale**: the system's steps only (12, 13, 15, 17, 20, 22, 28, 34), three
    weights with one job each (semibold said, regular read, medium small), tracking
    only on display sizes, tabular numerals where they tick or stack, no paragraph
    ending on one word.
  - **A steady clock** (Metronome): the board moves a keystroke at a time and sentences
    ride over it as captions. Where it differs from the uniform clock rejected on
    2026-12-10: a sentence no longer flashes past, it stays up until it has been read.
  - Hold for 2×, as in Shorts, shown on the speed control itself.

## What the owner rejected

- Glossy keycap lumps, and anything that reads as a keycap or a die.
- Word tricks, letter puns and letters inside a mark.
- Coloured grid tiles. Excessive glints and sparkle. Square softbox reflections.
- A literal mirror ball. Anything that "kinda looks slop".
- Dark icons that look "unpressable, disabled", and anemic grey tinted versions.
- Sheen across Crosstopher's face.
- An ink-dark dark mode, where the grid goes to ink and only the eyes stay lit.
- Invented screens and states.
- Post-game (endgame prototype, 2026-12-10): one serif sentence as the screen ("the
  Line"). "The Poster" as the main thing. The first play-by-play, on a uniform clock:
  its pacing was "horrible" because it skipped the important things.
  `design/post-game/ENDGAME.md` is what was approved.
- Post-game (endgame on a real room, 2026-12-11): the board lighting a pick's squares
  seconds before the sentence that describes them arrived. What is lit belongs to the row
  under the line, the same principle as "the board and the log are one position".
- Endgame on iOS (prototype on the phone, 2026-12-12):
  - Four of the five looks: Glass (the shipped glass bay), Reel, Drum and Lights down.
    Paper won.
  - Time-lapse, a running clock with long gaps cut, as the play's clock.
  - A crossing-word label in a word's head. The board lights a whole word, not a
    square, so a second word tied to one square read as nonsense. The head names the
    open word and no other.
  - "N goes in a row" in a word's history. A merged row reads like any other, its time
    the span of its goes.

## How the owner likes design work run

- Lead with a point of view and named directions; give an honest read, including
  weaknesses, not a neutral survey.
- Go wide first (a breadth round of many concepts), then vary the chosen one along
  separate axes (composition, look), then merge.
- Judge icons at real size: a 60 pt home-screen row and true favicon pixels, not
  only the 1024 render.
- Show work on one review page with sheets in light, dark and tinted.
- Every shipped render is reproducible from committed source and args.
