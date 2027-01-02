---
status: normative
---

# The solve screen: Home Row (iOS layout contract)

Owner ruling 2026-12-05: "let's implement A". Direction A, Home Row, from the solve
screen rethink. This document is normative for the layout of the iOS solve screen. It
owns where things sit and what may move; `apps/ios/DESIGN.md` still owns materials,
motion and haptics, and `PROTOCOL.md` owns every wire behavior. The web UI is not a
visual spec for this screen, and Android follows later (`apps/android/PARITY.md`).
Final strings, the clue tag included, live in `copy/solve.yaml`.

## The point of view

The room moves, the instrument does not. Today the clue bar changes height, the
reaction button rides it, a feather veils the last row and rebus shoves the stack.
Meanwhile the letters sit 52 to 66 pt below where the hands expect them, over 64 pt of
nothing. Home Row keeps the stack (system toolbar, board, clue, keys) and fixes its
physics: letters at the system keyboard's height, verbs where the space bar lives, and
a dynamic clue bar that never changes size.

```
+----------------------------------+
| status                           |
| (<)        (o 12:58) (^) (BYA)   |  system toolbar, unchanged
| +------------------------------+ |
| |            BOARD             | |
| +------------------------------+ |
| [ 16A With 23-Across and 41-   ] |  dynamic clue bar, constant
| [ Down, classic 1967 film      ] |
|  Q  W  E  R  T  Y  U  I  O  P    |
|    A  S  D  F  G  H  J  K  L     |
| [REBUS] Z  X  C  V  B  N  M [<x] |
| [ :) ] [ < ] [ -> Across ] [ > ] |  verb row
|                                  |  basement
+----------------------------------+
```

## The rules

Each rule is a pass/fail test. Rules marked (unit) are unit tests over the layout
function (`SolveLayoutTests`); the rest are judged on device and in screenshots.

| #   | Rule                                         | Test                                                                                                                                                                                                                                                                        |
| --- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | **Hands know the keys.**                     | (unit) The bottom letter row's centre is within 10 pt of the system keyboard's on every device class.                                                                                                                                                                       |
| L2  | **Clue length moves nothing.**               | (unit) The dynamic clue bar's frame, the board's frame, every key's frame and the reaction key's frame are functions of screen size, safe area and text size only. The layout function takes no clue.                                                                       |
| L3  | **The room moves, the instrument does not.** | With no input, nothing on screen moves by itself except people (cursors, letters, pucks, stickers) and the clock.                                                                                                                                                           |
| L4  | **Chrome never covers its subject.**         | (unit) At rest no chrome frame intersects the board's frame. A zoomed board is drawn on under the dynamic clue bar to the deck's top, never under a key; its window still ends at the band's floor, so what the bar covers is what a pan has put out of the window (below). |
| L5  | **Slack rises.**                             | (unit) Gaps between board, dynamic clue bar and deck are constants of 12 pt or less. Leftover height goes above the board, or into side margins when the board is height-bound.                                                                                             |
| L6  | **Truth by construction.**                   | (unit) One pure function of (screen, safe area, text size) produces every band. The bands tile the screen height, and L1, L4 and L5 hold for 375x667 (no bottom inset), 390x844, 402x874, 393x852, 430x932 and 440x956.                                                     |

## The layout function

`SolveLayout.make(screen:safeArea:textSize:)` in
`apps/ios/Sources/CrossyUI/SolveLayout.swift`. Inputs: the screen size, the room
container's safe-area insets (top is the status bar plus the system toolbar, bottom is
the home indicator) and the system text size, which sets only the dynamic clue bar's height
(`design/solve/ACCESSIBILITY.md`). Output: every band and every key frame in screen
coordinates. Views are thin readers of the result.

### Device class

Width alone picks the class: under 380 pt is **compact**, 380 to 419 is **standard**,
420 and up is **large**.

| Constant                                           | compact | standard | large |
| -------------------------------------------------- | ------- | -------- | ----- |
| Gap, toolbar to board                              | 4       | 4        | 6     |
| Gap, board to dynamic clue bar                     | 8       | 6        | 10    |
| Dynamic clue bar height (3 x line + air; at Large) | 58      | 62       | 76    |
| Gap, dynamic clue bar to deck                      | 8       | 8        | 10    |
| Key height                                         | 44      | 50       | 53    |
| Row pitch                                          | 50      | 57       | 61    |
| Pad under the verb row (above the safe area)       | 8       | 24       | 28    |

The deck is built up from the bottom: safe-area bottom, the pad, the verb row, three
letter rows. The dynamic clue bar sits on the deck, the board band on the dynamic clue bar, and the
band's top is the toolbar's bottom plus its gap. The board is as large as fits in the
band: when the band is taller than the screen is wide the board is width-bound and the
leftover height goes above it (its bottom edge is anchored to the band's); otherwise it
is height-bound and centred, the leftover going into equal side margins. A device not
in the table below gets its class's constants and the same construction.

**The full-width snap.** A sliver of canvas beside the board reads as a mistake. When
the height-bound board would fall short of the screen's width by 8 pt or less, the deck
(letter rows and verb row together) drops by exactly that shortfall, taken from the pad
under the verb row; the dynamic clue bar rides on the deck, the band grows by the same amount,
and the board runs the full width. L1 wins over the snap: if the drop would put the
bottom letter row more than 10 pt from the system keyboard's, the deck stays and the
margin stays. A shortfall past 8 pt (the compact class, 393x852, 430x932) keeps the
inset, centred board. On 390x844 the deck drops 6 pt, on 402x874 3 pt.

A board whose whole-board fit would put cells under the legibility floor (15 pt) fills
the whole band and pans inside it, as today. The zoom model is out of scope here.

### The board past its window

The owner, 2026-12-30, on a phone: "zooming in, we used to have the grid appear under the
clue bar (but this seems to have disappeared". The board's drawing runs from the screen's top
edge to the deck's top (`boardDrawing`). Its window does not change with that: where a fitting
board rests, how far a pan goes, which square the camera brings in and which square a finger
may press are all measured against the band, and the rest of the drawing counts as covered
(`gridOcclusion`). A touch on the bar is the bar's, and beside it or in the gap above the keys a
touch does nothing. A finished board is drawn to the band's floor, since its story has the space
below.

At the foot (`BoardFoot`), both in the canvas's own colour, so that they show only where the
board is behind them: a veil the shape of the bar, 0.9 or 0.97 with a picture on the board, under its glass, which keeps the
clue's ink at 7:1 or better over anything (solid under Reduce Transparency), and a fade that
begins beside the bar's lower half and is all but done at its foot, so that no key looks to have
cut a square and no letter leaves its feet in the gap. Stickers and Crosstopher's wake are on squares and end where the drawing ends. The
rebus lens, a held square's menu and an ask float: the lens keeps to the window.

**A picture past the grid** (PROTOCOL.md section 12, "A picture on the board"; `BoardLimits`).
Where the whole picture fits the window at a cost to the squares of a twentieth or less, the board
opens fitted to the picture. Where it costs more, the board opens fitted to the grid, a pinch goes
on out until all of the picture is in the window, and only then steps the board back to its people.
A pan reaches the picture's edges, except on the board as it opened, where a drag is still the
swipe to another word. Below the legibility floor a tap chooses no square and brings the board back
in under the finger. When the picture goes (Plain grid, a finish, one that never came), a board at
rest glides to where it would have opened and one that somebody has moved goes only as far as it
must. A board with no picture past its grid keeps every number it had.

### Budgets

Points from the top. The function reproduces these within 0.5 pt.

| Band                | 375x667                                              | 390x844                                   | 440x956                           |
| ------------------- | ---------------------------------------------------- | ----------------------------------------- | --------------------------------- |
| Status bar          | 0-20                                                 | 0-47                                      | 0-62                              |
| Toolbar (unchanged) | 20-64                                                | 47-101                                    | 62-116                            |
| Gap                 | 4                                                    | 4                                         | 6                                 |
| Board               | 68-391 (323 square, centred, 21.5 pt cells on 15x15) | 105-495 (390 full width, snapped, 26 pt)  | 122-562 (440 full width, 29.3 pt) |
| Gap                 | 8                                                    | 6                                         | 10                                |
| Dynamic clue bar    | 399-457 (58)                                         | 501-563 (62)                              | 572-648 (76)                      |
| Gap                 | 8                                                    | 8                                         | 10                                |
| Letter rows (3)     | from 465; key 44, pitch 50                           | from 571; key 50, pitch 57                | from 658; key 53, pitch 61        |
| Verb row            | 615-659                                              | 742-792                                   | 841-894                           |
| Below               | 8                                                    | 18 + 34 safe area (24 less the 6 pt snap) | 28 + 34 safe area                 |

System keyboard letter-row centres, measured on iOS 27 simulators: 390x844 at 594,
648, 702 (space row 756); 440x956 at 688, 744, 800 (space row 856). 375x667 is derived,
not measured: a 216 pt keyboard of four 54 pt rows gives 478, 532, 586. Home Row's
bottom letter row centres: 587 (375x667), 710 (390x844, after the snap), 806.5
(440x956), all within L1's 10 pt. The layout carries its own estimate of the system row
(122 pt above the safe-area bottom on large phones, 108 on the others with a home
indicator, 81 with none) to decide the snap.

## The deck

Four rows. The three letter rows keep today's content and look: QWERTY, REBUS at the
left of the third row and backspace at its right, the clear glass key (ID-4). Key
spacing 6, side inset 12, heights per class above. Keys fire on touch-down with the
existing haptic tick (SP-i2, owner ruling, unchanged).

**Held Backspace repeats** (17.6). The first delete fires on touch-down like every key.
Held past 350 ms, Backspace repeats at about 12 a second (one step every 83 ms), each
step through the same Backspace rules as a tap, with a soft tick lighter than the
press's. The repeat stops by itself when a step would change nothing, and it never
crosses into the previous word, even with backspace into the previous word on: a held
key stops at the start of the word it is in, and only a fresh press crosses, so in a
shared room a held key cannot chew through a friend's word. In a rebus entry the held
key trims the entry and stops when it is empty, never closing it (`design/solve/REBUS.md`). Lifting the finger, a second finger on
any other key (the verb row and the reaction key included), the app resigning active,
and the deck leaving or being covered (a terminal status, a check vote, the clue list,
the fan opening) all stop it. No other key repeats. The timing is `KeyRepeat`, a pure
state machine (idle, armed, repeating) over an injected clock.

The **verb row** sits in the system keyboard's space-bar position. Left to right:

- **Reaction key**, at the emoji key's position (under REBUS). It replaces the floating
  reaction button. Its frame never changes, in any state.
- **Previous clue.**
- **Direction bar**, the wide key in the space bar's place. Its face shows the current
  axis as an arrow and the word Across or Down. A tap switches direction, the same
  action as tapping the current cell. No hold or drag behavior yet.
- **Next clue**, at the return key's position.

The reaction key is as wide as REBUS (1.5 letter units plus half a spacing), so it
stacks under it. Previous and next are each 1.7 times the reaction key
(`DeckLayout.verbArrowRatio`), and the bar takes what remains (owner, 2026-12-06: "Let's
also make the left and right arrows wider, and shrink the space bar. Direction switching
does not need to be this big."). Before, all three keys were the reaction key's width and
the bar 190, 199 and 226 pt.

| Verb row (pt)  | Compact (375) | Standard (390) | Large (440) |
| -------------- | ------------- | -------------- | ----------- |
| Reaction key   | 47.6          | 49.8           | 57.3        |
| Previous, next | 80.8          | 84.7           | 97.4        |
| Direction bar  | 123.8         | 128.9          | 145.9       |
| Fan slot (x5)  | 54.7          | 57.2           | 65.7        |

The bar's face (arrow and word, 15 pt medium on both grounds) measures 69 pt of ink at
its widest ("Across"), so on the compact class it keeps about 27 pt of glass each side.

Every key, verb keys included, carries an accessibility label, and VoiceOver
activation fires it.

**The deck is one object** (17.1b, owner device finding on 17.1). The letter rows and
the verb row, reaction key included, are one instrument container in the room. When
the deck arrives (a live room's settle beat, when REST lands) the instrument rises the
way the system keyboard does, from just below the screen's bottom edge
(`SolveLayout.deckRise`, the deck's top to the screen's bottom), on the chrome spring;
the board and the dynamic clue bar fade in place on the same beat. Before, the reaction key and
the dynamic clue bar popped in unanimated while the letters flew in from a full screen height
below and slid past the key. Inside the instrument the deck only ever changes in place:
a terminal status or a seat change crossfades the letter rows and the verb keys while
the reaction key stands. Under Reduce Motion the arrival is a cross-fade in place.

## The reaction key and its fan

Opening the fan never puts anything over the board or the letter rows. While the fan
is open the verb row itself becomes the fan: previous, the direction bar and next give
way to the emoji choices in place, and return when it closes. The reaction key stays
where it is throughout.

The row re-divides; it never swaps (17.1b, owner device finding on 17.1). The verb row
is one view, drawn with the reaction key in one glass container, as five pieces that
are the verb keys while the fan is closed and the emoji keys while it is open
(`SolveLayout.verbRowFrames`, pinned in `SolveLayoutTests`). Closed, the first piece is
previous, the last is next, and the three middle pieces ride inside the direction bar,
fused into its one surface; open, all five take the fan's equal slots. Since 17.6 the
arrows are wider than a slot, so previous and next narrow in place into the outer emoji
keys while the bar divides into the middle three, which fan out past the bar's closed
edges into the room the arrows give up; every gap stays 6 pt through the walk. The
centre piece keeps the bar's centre so its face never slides, and the arrows' chevrons
hold their closed centres while they fade, so no glyph slides either. Each piece
walks between its two frames on the chrome spring (response 0.30, damping 1, no
overshoot); the glyphs replace inside the glass, the outgoing face shrinking to 0.8 as
it fades on the key-press spring (0.14) and the incoming growing in from 0.8 on the
chrome spring. The key's face swaps to its open form by the same replace. Closing walks
the same path back, the highlight's tint dropping at once so it never stretches across
the re-gathering bar. The motion starts on touch-down and hit-testing never waits for
it: the hold-slide reads the fan's final geometry (`fanSlot`) from the first touch.
Under Reduce Motion the glass cuts to its new division and the faces cross-fade where
they stand. In a deck-less state there are no verb keys to divide, so the emoji keys
grow in place from 0.9 at their own centres.

The fan keeps every capability it had (ReactionFanModel is unchanged):

- The personal five (D25), re-dressed live when Settings changes the set.
- Hold, slide, release: touch-down opens, sliding along the row highlights, releasing
  over an emoji fires, releasing on the key stands the fan open, releasing anywhere
  else cancels.
- Tap, tap: a standing fan fires on a tap of an emoji, closes on a tap away (the touch
  still lands) and after about 3 s idle.
- Firing always closes the fan. Sends stay gated by the set and the 5/s cap; stickers
  land on the board at your cursor, as today.
- A check vote waits for an open fan (`design/check-vote/UX.md` U11).
- The key and its fan stand in every room status (completed and abandoned included)
  and for spectators, at the same frame.

## The dynamic clue bar

- One constant height per device class and text size: 3 x line + air, the line the
  step's on compact and standard and the clue's on large, air 10, 14 and 22, the text
  size clamped at AX1. 58, 62 and 76 at Large (`design/solve/ACCESSIBILITY.md`). It is
  all text: the chevrons left the bar (they are verb keys now), and so did the fan's
  corner.
- The label (for example `16A`) runs in at the start of the first line, in a
  fixed-width column sized to the puzzle's widest label, so the clue's first glyph has
  one horizontal position for the whole puzzle.
- The lines a clue takes are centred vertically in the bar (owner ask 2026-12-05): a
  one-word clue sits in the middle, a full slot fills it evenly. The frame never moves;
  between a one-line and a two-line clue the words shift by half a line.
- Type is 15 pt medium. On the large class the bar holds three lines at 15 pt and the
  type never changes. On compact and standard a clue that fits two lines at 15 pt shows
  that way; a longer clue steps once to 13 pt, three lines. The step is a crossfade; the
  frame does not change. These are the Large sizes; at other text sizes the clue, step
  and tag follow `SlotTypeScale` (Subheadline, Footnote, Caption 1).
- The step is chosen by real text measurement (CoreText line counts at the bar's text
  width), never by character counts. `ClueSlotType` is the pure choice over measured
  line counts.
- A clue that still does not fit fades at its tail. A tap on the bar or a pull down
  opens the full clue list over the keys (the next section).
- What else may stand there, and until when, is one rule: nothing stands over the clue once
  somebody is solving (`design/solve/ASKING.md` A27).

## The clue list (17.4)

Choosing a clue is when you most want to see the board, and the one time you do not
need keys. So the list takes the keys' half of the screen and never the board's.

```
+----------------------------------+
| (<)        (o 12:58) (^) (BYA)   |
| +------------------------------+ |
| |   BOARD, whole and live      | |
| +------------------------------+ |
| [ 47D What a full room makes   ] |  the bar: pinned header, never moves
| [------------------------------] |
| [  40 Giver, no strings        ] |
| [  47 What a full room makes   ] |  your clue, centred, marked
| [  48 Harbor sight at dawn     ] |  the list, over the deck
| [                              ] |
+----------------------------------+
```

- **The frame.** `SolveLayout.clueListFrame`: from the bar's bottom edge to the
  safe-area bottom (the home indicator's top, or the screen's edge with none), at the
  slot's width. 375x667: 457 to 667. 390x844: 563 to 810. 440x956: 648 to 922. It
  contains the letter rows, the verb row and the reaction key, and never intersects the
  board (L4 holds while it is open; `ClueListOverKeysTests`).
- **The bar is the header.** Its top edge never moves. While the list is open it shows
  the current clue in full: up to four lines at 15 pt, a longer clue stepping once to
  13 pt, the tail fading only past four lines at 13 pt (`ClueSlotType.openStep`). A clue
  that needs more than the bar grows the header downward into the list's area, never
  upward into the board.
- **It opens at your clue.** The current clue's row, in the current direction's section,
  centred where the list allows and marked as today, already there when the list fades
  in: no scroll animation (`ClueBrowserList.openingRowId`).
- **A row tap** lands on the word's first empty cell, or its first cell when the word is
  full: the rule the next and previous keys use (`ClueBrowserList.rowTapTarget`). The
  header shows the chosen clue and the list closes, as before. This diverges from the
  web's pointer rule, which lands on the first cell.
- **Closing.** A tap on the bar; a drag on the bar (up closes, down opens); an upward
  drag on the list once it rests at its end (the system sheet's arbitration, mirrored);
  a row tap; and the room's own yields (the facts sheet opening, the room turning
  terminal).
- **The morph** is the glass melt, retargeted: the top edge holds and the bottom edge
  unrolls over the keys. The deck is covered, never pushed: everything of it above the
  surface's moving edge is masked away, so no key's glass shows through the list's, and
  the whole instrument takes no touches while the list is open. Reduce Motion cuts, as
  the melt always has.
- **States.** Watching and abandoned open the same list over their words and the
  reaction key. The completed room keeps its own sheet from the Analysis door,
  unchanged by 17.4.
- Nothing covers the board, so it stays live: friends' letters, cursors and stickers
  keep arriving while you browse. Typing waits until the list closes.

## Rebus

`design/solve/REBUS.md` owns rebus entry. Composing moves nothing: the entry stands beside
its square, off the word being solved (R6), and the dynamic clue bar keeps the clue throughout
(R8). The interim rule that put the entry in the dynamic clue bar's frame is retired.

## States without the deck

Every state routes through the same layout function, and in none of them does the board
move when the clue changes.

- **Watching (spectator).** The Watching line and the Join in button stand in the
  letter rows' frame. The reaction key keeps its frame.
- **Completed.** The board keeps its solving frame (no reflow at completion); the clue
  slot keeps its frame as the Analysis door; the deck's frame is empty canvas apart
  from the reaction key. The analysis melt still opens from the bar as a bottom sheet.
  Known interim: the empty deck area is accepted while the endgame is redesigned
  separately.
- **Abandoned.** The one-line notice stands in the letter rows' frame; the reaction key
  keeps its frame.
- **A check vote** turns the deck into two keys in its own frame (`design/check-vote/UX.md` U11).
- **Opening** (the live room before REST lands) withholds the board and the deck, as
  today.

## A wide window

On an iPad, a window too wide for the phone's column has a layout of its own, in
`apps/ios/Sources/CrossyUI/Wide/`. There are two, and a person has the one they last chose. It is
kept on the iPad by its name (`WideChoice`), and one that cannot be read is Both lists.

- **Both lists** is what a wide window opens with. On its side: the board at the left, your clue at
  the head of the column beside it, Across and Down under it in full, the verb keys at its foot, and
  the letters along the foot of the window. People stand on the clues they are on. Upright: the
  phone's clue bar and keys under a larger board.
- **Both ways** has the largest board, with your clue at the left of it and the one that crosses it at
  the right, or the two under it in an upright window. Neither moves as you type. A press on the one
  that crosses turns to it, and a press on yours opens every clue.
- **The menu** at the head of the room's bar has the two by name, each with a small picture. `\` goes
  straight from one to the other, as on the web it hides the clues and brings them back. A change
  keeps the square, the direction and a rebus that is half typed.

### What a layout is

A layout is one entry in `WideLayout.all`: its stored name, its name for people, its picture, its
places, and a view of what stands beside the board. Its places are one pure function from
`WideWindow` to `WidePlaces`, which become the room's `SolveLayout`, so the board, the keys, the clue
bar and the finish stand where they are told and ask nothing about the window.

- **The window decides, never the device.** On its side from 900 by 600 points, upright from 560 by 640. A window narrower or shorter than that is the phone's room, whole.
- **L2 holds.** A layout is given no clue, no person and no letter.
- **It is told whether there are keys, and never why** (`WideWindow.Holds`). `WideFenceTests` fails
  on a layout that names a keyboard, a pen or a device. A layout may want no letter keys where it
  could have them (`WideLayout.hasKeys`), and is then asked as if they were away.
- **Nothing is over anything else**, at any window, grid and text size (`WidePlacesTests`). Every key
  is 44 points or more. Where there is too little width for the verbs in a row they stand three over
  three with the keys button among them, and the open fan has their places.
- **A list follows your clue** and keeps the two after it in sight, as W5 has it in `FRAME.md`. It
  moves only when it must.
- **A square is at most 120 points**, where a phone's stops at 72, so that a 5 by 5 is not lost on a
  desk.
- **A board at rest is at rest in the next window.** A window turned or made another size opens the
  board as it would have opened there. A board somebody has zoomed keeps its zoom, and moves only as
  far as it must (`BoardWindow`).
- **A screen reader** goes from your clue to the board, Across, Down and the keys.

**The finished room** is the same in both. On its side the story stands beside the board, from the bar
to the foot of the window, and the board is where Both lists had it with no keys. Upright the story is
under the board, as on a phone. The menu leaves the bar, since there is nothing to choose. A page beside the
board is tall, so Finished board stands on its line with the log over it and what follows under it, and is
drawn up only as far as what follows needs. A finger may leave the page anywhere on that way
(`EndgameTail`).

### The keys on a wide window

The board, or the lists, have the room the letters leave, in one movement: the letters go down out of the
window, the board grows, and what is beside it goes and comes back set for its new width, since words that
are set again at every width on the way cannot be read. The button that brings the letters back is at the
end of the verb keys, where it put them away.

The system looks for a keyboard only once it has been asked, so the app asks as it starts
(`HardwareKeyboards`), and a room is born knowing. It never opens with letters and then drops them.

`LetterKeys` decides whether the letter keys are on the screen. Each room has one, it is pure, and
nothing else decides it. `LetterKeysFeed` passes on what the system reports. The phone's room has its
keys always, with a hardware keyboard attached too.

| What happens                                               | Keys                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------- |
| The room opens with a hardware keyboard attached           | away                                                                  |
| The room opens without one                                 | shown                                                                 |
| A keyboard is attached                                     | away, and an earlier press of the button is forgotten                 |
| The keyboard is taken off                                  | shown, likewise                                                       |
| The first letter from a keyboard the system did not report | away, as for a keyboard attached                                      |
| A pen starts to write                                      | away                                                                  |
| A finger on the board after the pen                        | shown, unless a keyboard is attached                                  |
| The keys button                                            | the other way, and that holds until a keyboard comes or goes          |
| VoiceOver is on and no keyboard is attached                | shown, whatever the pen did; a press of the button holds here as well |

The pen's event is sent at its first rest, 1.2 s after it goes up, so that the board is never another
size under it. Somebody watching, a room its host ended and a finished room
have no keys. While the keys are away the room publishes no keyboard frame, and a check vote is
answered on the small pair in the clue bar. The web's rule is `FRAME.md` W8: a browser cannot tell
whether a keyboard is attached.

### The Pencil

On an iPad with iPadOS 27 the Apple Pencil writes on the board in both layouts (`CrossyUI/Pen/`, over
`CrossyPen`). Before iPadOS 27, on an iPhone and in a narrow window it does what a finger does.

- **A finger never writes, and the pen never moves the board.** Each has its own gestures there
  (`PenSurface`), and there is no state in which the pen is out. Whatever stands in front of the board, a
  button, a menu, a popover or a sheet, takes the Pencil as it takes a finger.
- **While the tip is on the glass, a finger starts nothing on the board.** As soon as it is up, a finger does
  all it does. Buttons are never affected.
- **What a palm did is taken back.** iPadOS cancels a palm's touch, but only after it has moved something. A
  pan or a pinch that is cancelled, or is under way as the Pencil lands, puts the camera back where it began
  (`CameraGrip`). Where the pen writes a pinch waits until it has changed by 0.12, which is 24 points
  between two fingers 200 apart.
- **A press of the pen is told from a line as it lifts** (`PenPress`): 80 ms or less and 12 points or less, and
  no letter under way in that square. The ink is there from the first point either way. Where the board is
  stepped back from, a line brings it back and writes nothing.
- **A letter is its writer's alone until it has been read.** Its lines stand in the square over
  whatever is there, and nothing is sent. It is finished when the pen has been up 0.42 s or is writing
  in another square. Then it goes as a key's letter does, with its hand, and the cursor stays with the
  pen. It is a guess if guesses were on when it was written, and in an open rebus it is the next letter.
- **Scribbling out** clears every square with a fair part of the scribble in it.
- **A doubt is the writer's.** What the letter was read as stands small in the corner. A press on any
  handwritten square shows what it was read as, on an iPhone as well, and the writer has the other likely
  letters beside it. Choosing one sends the same hand with another letter.
- **A friend's letter that arrives in the square being written** is written over, as it would be by a
  letter typed then.
- **Caught half way.** With the connection lost a letter waits in the room as a typed one does. If the
  app goes out of sight first, a letter not yet read is kept and read on return, unless a friend has
  written in its square since: theirs stands, and the lines fade. In a room that ends they fade too.

A hand is drawn where the letter would be, as on the website: a friend's in their colour with 15% ink in
it, your own and a finished board's in ink, a guess in graphite, and no line thinner than 0.05 of a
square. A friend's has more ink on a tinted square or one marked wrong, where it would not stand 3 to 1.
The endgame's board and the titles' tiles keep the hand of the letter that stands. The replay, before
that letter lands, is in print.

## Removed

The floating reaction button, the feather above the clue bar, the clue bar's variable
height and its chevrons, the rebus field above the deck, and the dead gap under the
board.

## Out of scope and queued

Track numbers are `ROADMAP.md` Phase 17's. Cursor by shape and dark board contrast
landed as 17.2 (#366) alongside this contract; 17.3 made its outlines an optional setting
and restored the tint marks as the default (apps/ios/DESIGN.md §2).

- 17.5: the rebus entry on the cell, now `design/solve/REBUS.md`.
- 17.6: key callouts and touch-up commit (held Backspace and the verb row's proportions
  landed, above).
- 17.7: the zoom model and the large-grid opening.
- 17.8: friends in the toolbar.
- 17.9: Android. The web is unscheduled.
- 17.10: accessibility, `design/solve/ACCESSIBILITY.md`. The bar follows text size (a2).

## Rulings this supersedes

All superseded by the 2026-12-05 ruling, and amended in place where they are recorded:

- **The full-bleed board** (owner ruling 2026-07-10, `apps/ios/DESIGN.md` section 2).
  The board no longer runs to the deck's top with the clue bar floating over it; it has
  its own band. A panned board may still draw under the toolbar until the zoom model
  lands. Brought back in part 2026-12-30: a zoomed board is drawn under the dynamic clue bar again,
  with its window unchanged ("The board past its window", above).
- **The clue-bar keep-clear rescue** (`apps/ios/DESIGN.md` section 2, PR #199): no
  chrome covers the board, so nothing needs rescuing.
- **The breathing clue bar** (owner ruling 2026-07-10, the ClueFitLab verdict;
  `apps/ios/DESIGN.md` section 4, the glass table and the morph targets) and **the
  feather** under it.
- **Deck geometry** (ID-4 via SP-i2, and the 2026-07-10 on-device ruling for a 53 pt
  key, `DeckLayout.swift`; `apps/ios/DESIGN.md` section 9). The glass pucks stand; the
  geometry is the per-class table above and the deck gains the verb row.
- **The 30 pt deck lift** (owner on-device ruling, recorded in `SolveScreen.swift`): the
  pad under the verb row is the per-class constant above.
- **The floating reaction button** (owner device pass 2026-07-14, `ROADMAP.md` Phase 7,
  and the `-reactionFanClueBarCorner` A/B): the fan lives in the verb row.
- **The completed room's reshape** (owner ruling and finding 2026-07-10, recorded in
  `SolveScreen.swift`: the deck leaves and the board takes its space): the board keeps
  its frame at completion.
- **The baseline rebus field above the deck** (`apps/ios/EXPERIENCE.md` launch cut), and
  the interim rule after it that put the field in the dynamic clue bar: the entry stands beside its
  square (`design/solve/REBUS.md`).
