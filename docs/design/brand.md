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
awake), the signed-out pages' plate (3D, awake; `docs/design/crosstopher/web/scene/`), the
favicon, the header mark and the post-game completion card's lockup (flat, asleep;
`docs/design/logo/`), and live, with drawn eyes, in the board's finish wake
(`docs/design/crosstopher/web/`). On iOS he is live on Welcome, the Scene's portrait crop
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
- Post-game (endgame prototype, 2026-12-10): replay as the centre of the screen, as a
  play-by-play whose pacing follows the content. The per-word instant replay is a
  "great concept", as a detail opened from a word and not as the main thing.
- Endgame on iOS (prototype on the phone, 2026-12-12), chosen to ship:
  - **Paper**: the record printed on the room's own ground with no card, one of the
    board's column lines carried down the page as the margin, glass only where the hand
    holds.
  - **The clue as the title** of a word's view, with "25 Across" as a small label above
    it (since 2026-12-13 the label is the pager, "‹ 7 Down ›", below).
  - **One type scale**: the system's steps only (12, 13, 15, 17, 20, 22, 28, 34), three
    weights with one job each (semibold said, regular read, medium small), tracking
    only on display sizes, tabular numerals where they tick or stack, no paragraph
    ending on one word.
  - **A steady clock** (Metronome): the board moves a keystroke at a time and sentences
    ride over it as captions. Where it differs from the uniform clock rejected on
    2026-12-10: a sentence no longer flashes past, it stays up until it has been read.
  - Hold for 2×, as in Shorts, shown on the speed control itself.

- Endgame reactions (2026-12-12): the reaction key as a segment leading the transport's
  glass, opening into the five the way the verb row does, with a press on a square at rest
  opening the fan there, and a ring on the square it lands on.
- Crosstopher on the web (2026-12-13): "Next door", the Still variant, plus the finish wake. Him
  as a render from his own scene with his eyes drawn live on the page from the scene's maths
  (`eye_fields`), body still, eyes only; the 3D Turning variant is not taken. The rules it
  accepts: awake on arrival (the signed-out pages, where he watches the gold seat and the
  pointer); once per game, on a finish seen live, the black square beside the last square opens
  its eyes, looks at it and closes (the replay's wake, below, is the same moment played back; the
  milestone glances of 2026-12-14 are now on the board too); and the header
  mark's gold cell is the room's lamp, grey while the room is reconnecting, lit when it is back,
  with him asleep throughout. He never reacts to letters, checks or reveals. Built in
  `apps/web/src/crosstopher/`; the plates and their recipe are in
  `docs/design/crosstopher/web/`. The signed-out pages take the "Scene" direction: his plate
  bleeding edge to edge, a wide crop across a phone's top and a tall portrait down a desktop
  window's left half.
- The completion card's mark (2026-12-13): the post-game share image
  (`packages/share-card`) drops the retired 3x3 grid mark for the asleep mark, the
  favicon's geometry, in the same lockup. The card is the record of a finished game,
  where people have gone home, so he sleeps; the link preview (`og.png`, the 3D render)
  stays awake.
- The finish wake in the endgame's replay (2026-12-13): the same wake, the first time a device
  watches a game's replay through to the finish, when play lands the last square. Never on a
  scrub or a step, never under Reduce Motion, never when he already woke live for that game in
  the session. The board, captions and final hold are untouched. Superseded 2026-12-14, below.
- Crosstopher wakes more often where it counts (2026-12-14). To "On web, his eyes open briefly in
  the header when a friend joins the room": "let's do 1". To "Wake at the end of every full
  replay, and hold for 6 to 8 seconds": "let's do 2". The header mark's eyes open on its flat face,
  blink once (blink.json's blink) and close, about a second, when another person joins: never you,
  a friend's reconnect or the roster a page arrives to, and joins within a few seconds make one
  blink. The finish wake holds about seven seconds, live and in the replay, and the replay wakes
  him at the end of every full watch, the first-watch and live-wake limits gone; still never on a
  scrub or a step. To "at half and at three-quarters, one black square next to the word just
  finished opens its eyes, glances at that word and closes. About a second, once per milestone per
  game, never under Reduce Motion": "let's do it". That ends "the only time he is on the board": a
  live fill crossing half and three quarters glances at the next word finished (the finishing fill
  is the finish wake's alone), and a glance, a finish wake and a join blink never overlap: the
  finish always wins and plays in full, cutting a glance or a blink short, and between a glance
  and a blink the later one drops. The numbers are `vectors/crosstopher/milestone-wake.json` and
  `wake-beats.json`. Nothing under Reduce Motion.
- Crosstopher on iOS (2026-12-13): "can we replace the crossy type intro on ios with him".
  Welcome opens on him, not on CROSSY typing into cells: large across the top in his room
  (the Scene's phone crop, `scene-wide`; the web's `stub` set stood in until it landed),
  body still, eyes only. Asleep when the screen appears, he wakes once and looks at the gold seat, the one
  the person is about to take, then watches it and blinks now and then; Reduce Motion
  shows him awake and still. The name appears once, as the plain wordmark under him, then
  the buttons. The tagline ("Crosswords you solve together.") is gone from iOS Welcome: the
  owner's call, the same day. The finish wake comes to the iOS board as on the web. His
  eyes on every platform are held to `vectors/crosstopher/`.
- Story's row tap (2026-12-12): "tap plays the go, Play continues". A tap on a row plays
  that go from its start and pauses at its end; Play goes on to the word's end. Chosen over
  "end of the go" (what shipped before), "start of the go", and "end, then a second tap
  plays it".
- Story's head (2026-12-13): the header set in type with no glass, the label a quiet pager
  ("‹ 7 Down ›") and the clue as the title. Leaving Story by a close at the head's end plus a
  pull down from the page's top, as a sheet closes. True paging between words: the next
  word's page follows the finger.
- The endgame's one bar (2026-12-12): one bar outside the sheet, belonging to the room, where
  Story rises above it and a pull moves the sheet and never the bar; the transport's glass
  morphing in place between Paper's faces and Story's; the react circle fixed at the bar's
  leading edge, in the same frame in every view.
- The endgame on the RC (device pass, 2026-12-13): "else, pretty good", beyond the four
  things it named (play's travel, the pull, the sheet's motion, the replay's pacing).
- The signed-out pages (2026-12-13): "scene is best. lets do it sans tilt just eyes". The Scene:
  his plate bleeds to the edge, down the left half of a wide window and across a phone's top, the
  page beside it in display type, the header the wordmark alone, the only gold his cell (primary
  buttons in ink). His body never turns; only his eyes move. Shipped first as stills with the eyes
  baked (`docs/design/crosstopher/web/scene/`). The room that won't open shows him with no cell
  beside him. Chosen over Ticket (the landing as a ticket stub), Plain page (full explaining
  sentences) and the Turning body. Plain page's wording for an invite link with no code was kept
  as the most honest.
- The replay's collision and opening (the pacing lab on the phone, 2026-12-13): "b and a is
  good" and "the first keystroke is good". Two captions at a time in fixed halves, a third
  waiting with a slow-down and at most half a second's hold; the opening as one row at the
  first keystroke, right or wrong. Chosen over holding the board for every collision, slowing
  alone (A), a pulsing hold (D), the first placement with a first-word row, and no opening at
  all (ENDGAME-SURFACE.md section 7.1).
- Deep gold for the web primary button (2026-12-13): "deep gold good". The fill takes
  `#86745a` at rest and `#76664f` on hover, in both themes, and the label stays white, now
  past 4.5:1. Chosen over the current gold, bronze, ink and a keyline.
- The Scene's eyes (2026-12-13): "i thought the crosstopher eyes were going to follow the cursor
  on desktop web". On a desk his eyes follow the mouse anywhere on the page and stay on it while it
  rests, looking back at the gold when it leaves the window; his body never moves (the Scene's
  ruling, "sans tilt just eyes"). The still stays the first paint, and the whole of him on touch,
  under Reduce Motion and where a room won't open. A turning body stays rejected.
- Crosstopher on touch, iOS (2026-12-14, the touch lab on the phone): "the 'all' is good
  interaction wise". All three together is the interaction: his eyes follow a finger anywhere on
  screen and go back to the gold on lift; a tap on him gets eyes only (a blink, then a startled
  widen, a side-eye on the third in a row, a light haptic); the phone's tilt drifts his gaze, off
  under Reduce Motion and Low Power Mode. A finger beats tilt; a poke wins over both. Body still.
  The first build's tilt (linear, capped at 0.25 of the gaze's travel) was "tilt barely
  perceivable"; the shipped curve is a 1 degree dead zone, then exponent 0.6 to 0.7 of the travel
  at 20 degrees, gain 1.0, recentring over 8 s. The numbers are `vectors/crosstopher/touch-*.json`.
  The lab's body lean on a poke (Settle) is out: the cut leaves a visible rim.
- iOS Welcome is the Porthole (2026-12-14): "surpsingly i like porthole and on the board", then
  "nah lets just do porthole". One object in the middle of the page: his portrait crop
  (`scene-tall`) behind a round window, the gold a lit column at its right rim; the ways in as round
  logo-only keys set into the window's lower rim, Apple at the foot, Discord forty degrees to its
  right, another way forty to its left; the Harfang wordmark under the keys; Privacy and Terms at
  the foot. He is live to touch, so a finger on a key makes him watch you choose.
- Alternate app icons on iOS (2026-12-14): "let's design a nice selector for the icons, with first
  snow, orbit, library, windfall, drift, and maybe whatever neon comes up with." Five rooms ship
  beside the default (named Studio in the selector): First Snow (his grid in the cold, snow on
  every cell, a knit beanie), Orbit (a planet of his own, a bone ring, the gold his moon), Library
  (cherry spectacles, walnut, shelves), Drift (a red scarf in a snow bank) and Windfall (a maple
  leaf caught on his corner), each with light, dark and tinted as the default treats them. Then,
  the same day: "i like onsen with calmer water. let's add it". Onsen is the sixth room: a
  hot-spring bath, a folded towel on his head, a yuzu as the gold beside him. Its first render's
  rippled, mirroring water became a still milky bath, then "a little less milky": translucent, his
  body soft below the surface, and the basalt stone went. All of them are chosen in Settings >
  App icon, a page of large icons at their true shape with a ring on the current one, not a list
  of rows (`docs/design/logo/app-icon/README.md`). On Onsen: "we'll replace it if necessary".
- The App icon page's mark is the Ink check (2026-12-15): the ring that sprang across the grid
  between choices was "a gaudy 60fps big ring". Of six directions (still ring, ink check, name
  pill, spotlight, gold cell, lift) the owner chose "ink check": a small ink disc with a check on
  the current icon's lower trailing corner, cut out of the canvas by a rim of it. It pops in place;
  nothing travels. The art stays whole.
- The web endgame's clue list (2026-12-14): "page is good". In the finished room the list is a
  third page of the column, after Paper and Story, in their frame: Across and Down on Story's
  header line, each row the time its word was finished, its clue, the word on its owners' washes
  and its count of wrong letters, naming nobody. Choosing a row opens that word's Story.
- The invite link's preview is Pulled out (2026-12-14): "let's do the pulled out invite card", and
  "no slop copy please". The Scene's wall, the gold cell slid out of its slot toward you, as a chair
  is pulled out from a table, him beside the empty slot. Full bleed, no words in the art; the
  preview's title says it: "Saved you a seat". Chosen over Saved seat, Panton and Lamp's on. The
  render and its args are `docs/design/crosstopher/invite/`.
- The web's arrival screens (2026-12-14, a prototype of three directions each): "ok go for it"
  to one pick per screen. Built in `apps/web/src/ui/arrivals/`.
  - **The invite: Pulled-out Scene.** The Scene as it stands, the same picture as the invite
    link's preview, beside the sign-in on a desk and across the top on a phone. On a phone he
    now takes less of the height (the Scene's brief band), so the app button and the first
    sign-in stay above the fold under Safari's bars. The invite never names the room (the link
    stays generic), so the prototype's room name, solvers and size are not on it.
  - **The empty rooms list: Quiet Alcove.** A framed window onto his cell where the rooms would
    be: asleep beside the lit gold, the empty line, and New game under him (the header's New
    game steps aside). Hover or focus cracks one eye open; a press wakes him onto the flaring
    gold, then the new game opens. Reduce Motion: still, and a press opens at once.
  - **A room or list that won't open: Lost Plinth.** One card, his window with no cell beside
    him over the words and the buttons. The same card is the whole page where a room won't open
    (taking the Scene's place there) and sits in the panel where the rooms or puzzles won't
    load. He glances about a beat at a time and looks toward a hovered button; Reduce Motion
    holds one look per failure. Every button 44 px tall, and the failed address never printed.
  - In the signed-in shell, while he is on the page, the sidebar and phone header drop the flat
    asleep mark for the wordmark alone: one Crosstopher per screen.
- The web room's bar as four doors (2026-12-14): "looking great". Each object in the bar opens
  what it names: the room's name the room (facts, Invite, Party mode), the clock the game
  (Check, the host's End game, quiet until its confirm), the group the people ("all can open
  roster"), and a phase slot on the right carries the one action the room's phase calls for.
  Built in `apps/web/src/ui/GameToolbar.tsx`.
  - **You are a square, at the far right.** You are drawn as a crossword square in your colour
    with your initial, everyone else as round faces, and the square stands for you wherever you
    appear (the bar, your row in the people panel). Your square opens your own panel.
  - **No theme toggle in the room** ("we can remove theme toggle").
  - **The rail rests collapsed in a room**, to its icon strip, and back leads the bar at every
    width; ⌘B opens the rail for a look.
  - **The clock sits beside the room's name**, on a desk too ("left is fine here"), so a clock
    that grows (a dot becoming a check, 9:59 becoming 10:00) grows into the slack after it and
    the bar never shifts.
- The web's toasts (2026-12-14, a lab of five directions): "quiet is best". Quiet, a
  content-wide pill at the bottom centre in the system's own roles, several as a column, a
  repeat updating in place. Lamp, Island, Anchored and Notice were passed over. Built as the
  system `Toaster` (`apps/web/src/components/ui/sonner.tsx`).
- Dark puzzle previews in a cool moonlit key (2026-12-14): "moonlight is good, impl". The room
  cards' silhouettes light their open squares grey-blue (`#9DA5B3`, lattice `#878E9A`, blocks the
  void `#0A0910`) on iOS, web and Android, replacing the warm bone that read sickly in the dark.
  The bright variant ships, not the dim one; Lamp and Lattice were rejected. Light mode keeps
  the board's look.
- The Live Activity is Quarters (2026-12-14, the lab on the phone): "let's do quarters for dynamic
  island". Earlier the same day, of when he wakes: "i think he can show up for 1/2 done and 3/4
  done too ... and stay on for a bit longer". His flat mark leads the island and the lock screen,
  asleep; the room's fill reads as a whole percentage and four quarter bars; compact is him and
  the percentage, minimal is him inside the progress ring. He wakes, eyes only, for a beat and
  then sleeps: 8 s for a join, 10 s at half and at three quarters, 15 s at the finish, while the
  headline names the beat ("M joins", "Halfway", "Three quarters"). Each milestone wakes him once
  per game, a higher beat takes over a lower one, and Reduce Motion keeps him asleep. The rules
  are `IslandWake` (`apps/ios/Sources/CrossyProtocol/IslandWake.swift`).
- Party sound is Gilt (2026-12-15, a prototype of five directions for the TV): "gilt is good".
  First, of Porcelain: "i definitely like porcelain, maybe with the telstar success sounds".
  Gilt is Porcelain's tiles for everything frequent, and one gold bell, tuned like a handbell so
  it keeps its pitch on a phone or TV speaker, for the rare moments: the finish is a short tune
  that rises and lands home, a passed vote steps down three notes, the letter that ends a stall
  lifts three, the replay's end echoes the finish softly. Nothing glitters. Sound is not in the
  build yet.
- Pencil graphite may dip below 3:1 under the cursor coat (2026-12-15, after the Android
  screenshots): "this is fine". The 3:1 floor holds on the open, word and check coats.
- Proposal, not a ruling (2026-12-15, web pencil): web ink letters already sit at Schibsted
  Grotesk's lightest cut (400), so web pencil keeps ink's weight and graphite alone carries the
  difference. The alternative is lifting web ink to 500 so pencil can drop to 400. Awaiting the
  owner.
- The Moonlight board (2026-12-15, four dark directions on the real room): "ship moonlight".
  The dark game and room become one cool blue-black family and the gold lamp, your selected
  square, is the only warm thing: ground `#0E1017`, panel `#14171E`, slate squares `#303640`
  over `#040408` blocks, your word `#3A475A`, the lamp `#825D0D`, cool bone ink `#E8EBF1`. On
  web a friend's square wears their own colour, not house gold. Observatory (near-black, a lit
  lattice), Night paper (warm squares in a cool room) and Moon tile (light squares in a dark
  room) were rejected.
- The web's headings (2026-12-15, a lab of three directions): "masthead is good". Masthead sets
  the serif once per page, as its name, at 36 to 44 px regular; section headings, dialog and
  sheet titles, group labels and the profile name are sans. It answered the same-size serif on
  every heading, which "kind of looks amateurish, esp in keyboard shortcuts". Grotesk (sans
  throughout) and Ledger (small sans titles on a hairline) were passed over. The brand's own
  moments keep the serif. Rules in `apps/web/TOKENS.md` (Type).
- The party TV is Stage on Lamp's moonlit board (2026-12-15, after a sheet of every phase):
  "party tv is good". The board sits in the middle, faces and names in a strip below, the QR only
  in the lobby, in a corner; Crosstopher's shipped Scene render greets in the lobby and sees the
  room out at the finish, and between them the flat mark blinks on a join and dozes through a
  stall. The finish blooms toward gold. Built in `apps/web/src/party/tv/`.
- The remote for the room's replay is Band (2026-12-15, a prototype of three directions): "band
  is fine but the real crux here is ios app right". The room's state in words at the head of the
  endgame ("Playing with the room", "You're looking around"), a lasting line naming who moved it,
  or the two actions when you have stepped out, and a Together switch. Quiet and Baton were passed
  over. The iPhone is the remote that matters most.
- The party TV drops the Scene render (2026-12-15, the same day): "let's redo the party page to
  not have the same glam shots of crosstopher everywhere". The Scene's plate is already on the
  signed-out pages, the invite, both Welcomes and the link preview; the TV gives Crosstopher a
  form of its own at the lobby and the finish. The blink on a join and the doze through a stall
  stand.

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

- Endgame reactions (2026-12-12): a lone reaction key in the page's bottom corner, and a
  reaction pill in the top bar with the fan dropping under it.
- Story's head (2026-12-13): the glass pager capsule naming the neighbouring words ("‹ 31A ·
  22A ›"), and the "‹ Log" pill in Story's bottom glass.
- The endgame's bar (2026-12-12): the react segment inside the transport's capsule (B's
  re-dividing capsule), and a bar per view (Paper's at the margin line, Story's inside the
  sheet), which made react jump about 90 pt sideways and 15 pt up on a switch.
- The endgame's bar (RC device pass, 2026-12-13): play travelling across the bar from
  Paper's middle to Story's lead as a word opens ("i dont think animating the play button
  makes sense"). The faces now change in place, one cross-fade.
- Story's sheet (RC device pass, 2026-12-13): a pull that was finicky to start and precise to
  commit ("the drag bar seems finnicky and maybe very precise?"), and its motion and easing
  ("i dont think the sheet animation & animation easing is right": a 0.18 s fade in, a
  0.26 s ease-out down that ignored the finger, a spring back that overshot). Now a full-width
  grabber, a lower line with UIKit's projection, and one critically damped spring both ways.
- The replay's pacing on a real room (RC device pass, 2026-12-13): "the start was extremely
  slow and the ending was extremely abrupt": the board stood still about 2.5 s in the first 3,
  and play stopped on the frame the last letter landed.
- A tap on the board skipping play ahead (RC2, 2026-12-13): "undefined behavior". A board tap
  now opens the word, play running or not.
- The signed-out pages (2026-12-13): Ticket, Plain page, and the Turning body, where his body
  turned toward what he watched. Eyebrows over headings, anywhere. And the Scene's line under the
  landing's headline, "Everyone solves in the same grid, at the same time.", as sloppy: the
  headline stands alone, and no copy says "same grid" or "same time".
- The web log's eyebrow (crossy.party, 2026-12-13): "THE SOLVE, WORD BY WORD" in its own band
  over the rows, between rules and off the time and clue columns: "poor layout here. do we
  really need the eyebrow text here?" The name is now spoken only; Paper's rows run to the
  column's top. A wheel over the log dragging the whole page ("it should not do that!") went
  with it.
- The apps' wordmark in a system serif (2026-12-14): iOS Welcome set "Crossy" in New York and
  Android in its generic serif, standing in for Harfang: "the fake typeface". Four iOS Welcome
  directions built around it: "these kind of suck and seem uninspired". The answer was a formal
  set of brand assets, with the wordmark drawn from the Harfang outlines everywhere
  (`docs/design/logo/exports/`).
- iOS Welcome directions (2026-12-14), against the Porthole: Today (his wide crop across the top,
  the wordmark, glass capsules at the foot), One seat (the room close, one Sign in button, the
  seat lit from the render, the ways in on a sheet), On the board (the board's paper, him its only
  black square, the ways in as entries), and two mixes of Porthole and On the board: Window on the
  board (the window cut into the board's paper) and Keys in cells (logo-only keys in single
  squares, the square lighting gold under a finger). On the board was liked ("surpsingly i like
  porthole and on the board") before the ruling went to Porthole alone.
- Dark ink on the gold primary button (web, 2026-12-13): a near-black label proposed to
  lift white on gold from 3.65:1 past 4.5:1. Seen in screenshots: "i dont think black text
  on the button is right." The label stays white; the contrast gap is open.
- A floating video resting above the clue slot with a band of board between them (iOS room,
  2026-12-14, the first device pass of the deck published as the keyboard): the gap read as
  arbitrary. Then the ruling: "actually the pip should sit over the clues". And the next
  pass, with the video's bottom edge on the top of the keys: "the video is too close to the
  keyboard. how can we refine this systematically and in a maintainable, future proof way".
  The rule now: the video covers exactly the clue slot, its bottom edge on the slot's bottom
  edge, and the keys keep the gap they always had above them. Design and the system's own
  margin are separate things in the code, and a Debug build can draw the line
  (`apps/ios/DESIGN.md` section 4).
- Invite preview directions (2026-12-14), against Pulled out: Saved seat (the Scene's room, the
  gold cell lit as the seat, "Saved you a seat." set in type beside him), Panton (the grid laid
  down as a floor, a glossy bone S-chair empty on the gold cell) and Lamp's on (lights off by
  moonlight, the gold cell the room's lamp).
- The web endgame's clue list as a sheet (2026-12-14): "this yee yee ass sheet that pops up in
  the endgame". Also Card (a finder grown from the clue circle) and Board (no list, a dial of
  clues as the capsule's third face). Page was chosen.
- The web's arrival screens (2026-12-14), against the picks: Open Seat (the invite as one centred
  card, the gold flaring as you reach for Join), Table Header (a shallow band over the invite's
  title); First Card (him asleep in a room card's footprint on the shelf, no cell beside him) and
  Resting Split (the Scene's split inside the rooms panel); Empty Wall (the Scene's full-bleed
  split for a room that won't open, live eyes on the empty seat) and Gallery Cut (one wide
  framed photograph over a two-column block of type).
- The web room's bar, against four doors with you as a square (2026-12-14): 7c, you drawn as
  your cursor mark, was dropped, and 7b was picked over 7a (your door moved to the clue band and
  the keys). Before that, v6 set your own face first in the stack, apart only by a ring and a
  gap: "there needs to be more of an affordance for me vs the group".
- Live Activity directions (2026-12-14), against Quarters: Today (the island as it shipped, pucks
  leading and the clock trailing over a ticked meter, with no Crosstopher), Company (the crew as
  the subject, large pucks with the newcomer ringed, him beside them) and Porthole (his portrait
  render in a round window ringed by progress, the Welcome motif).
- Porcelain's finish in the party sound prototype (2026-12-14): "sounds like a very weak window
  breaking far away". A thin bell under a cloud of quiet, high, random ticks reads as glass
  shattering at a distance. The finish became a pitched tune on the bell (Gilt, above).

## Proposals awaiting the owner

Visual calls made in a build that the owner has not ruled on. Not rulings.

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
