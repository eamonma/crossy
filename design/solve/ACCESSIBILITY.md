---
status: proposed
---

# The solve screen: accessibility (iOS contract)

Proposed 2026-12-06, awaiting owner review. Written after the owner's note: "I don't
think we respect text size accessibility settings in the solve screen. This needs some
thinking, and the other accessibility things." This document extends `design/solve/UX.md` (the Home Row layout
contract) and is written against the screen that contract describes, its queued tracks
included (17.4 the clue list over the keys, 17.5 the rebus bubble, 17.6 key physics, 17.7
the zoom model). It owns how the solve screen meets each iOS accessibility setting and
assistive technology. `apps/ios/DESIGN.md` still owns materials and motion, and
`PROTOCOL.md` every wire behavior; nothing here changes the wire.

## The point of view

A crossword on a phone is a fixed budget: the board wants every point, the keys are
where muscle memory lives, and the clue is the only prose. So the answer is not "make
everything scale". Prose scales, controls show large content, the board zooms, and every
action a finger can do has a path that needs no finger on a 26 pt square. VoiceOver gets
a way to solve, not a label pass: the dynamic clue bar becomes the hub, words first.

## The audit

Run on iOS 27.0 simulators (390x844 and 440x956) in the offline demo room, plus a code
read of `origin/main` at d3265ca. Numbers below are measured from simulator screenshots
unless marked as code reading.

| Setting                      | Today                                                                                                                                                                                                                                                                                                                                                                                                           | Verdict |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Dynamic Type                 | Every solve-screen font is a fixed `.system(size:)` or a fixed `CTFont`: clue 15/13, tag 12, keys 21, list rows 14, list headers 11, direction bar 15, timer 13. AX5 renders pixel-identical to Large, clue list included. The check vote card is the exception: it uses text styles and scales without a cap.                                                                                                  | Fail    |
| VoiceOver                    | The grid is one element, "15 by 15 crossword grid", with no cells, values or actions. The dynamic clue bar reads "6 Across, <clue>": no length, no pattern, no way to move by clue from it. Keys are labelled and fire on activation, but without the keyboard-key trait, so VoiceOver's typing styles do not apply. No announcement for completion, words, friends or reactions; only the vote beats announce. | Fail    |
| Voice Control                | Keys, verb keys, toolbar items are named. The direction key's name flips between "Across" and "Down", so "tap Direction" does nothing. The slot's name is the whole clue. No way to type by voice ("type R"): there is no text input.                                                                                                                                                                           | Partial |
| Switch Control               | Every key is reachable by scanning; hold-to-propose and the fan have activation paths. Grid swipes have verb-key equivalents. The deck has no row groups, so item scanning walks 33 keys one by one.                                                                                                                                                                                                            | Partial |
| Hardware keyboard and FKA    | No handling at all: no `onKeyPress`, no `UIKeyCommand`. A Bluetooth keyboard types nothing. The web already has the vectored key map (`packages/typing/src/actions.ts`).                                                                                                                                                                                                                                        | Fail    |
| Bold Text                    | Honored: grid letters, keys and the dynamic clue bar all go bolder, and the slot's measure uses the same in-process `UIFont`, so measure and draw agree.                                                                                                                                                                                                                                                        | Pass    |
| Increase Contrast            | Board marks go outlined (`BoardMarkStyle.effective`). But the clear-glass keys turn mid grey under near-black ink: **3.2:1** (15.5:1 at rest). Clue tags and cell numbers sit at **2.7:1** and **2.9:1** on the light ground in every mode and do not lift.                                                                                                                                                     | Fail    |
| Reduce Transparency          | The slot and toolbar go solid white, as designed. The clear-glass keys go charcoal under near-black ink: **2.0:1**. The deck is close to unreadable. DESIGN.md section 4 promises a considered solid fallback for every glass surface; the keys missed it.                                                                                                                                                      | Fail    |
| Reduce Motion                | Gated: the camera follow, deck arrival, fan, stickers, glint, clue step, melt settle, vote card, confetti. Not gated: the key press scale (`KeyDeck.swift`, 0.93) and the vote count reveal (`SolveScreen.swift`, `voteAct = .revealed`).                                                                                                                                                                       | Mostly  |
| Differentiate Without Colour | Not read anywhere. Yours and theirs differ only by tint in the default mark style; who is who is colour plus a corner initial drawn at 8/36 of a cell (5.8 pt on a 26 pt cell).                                                                                                                                                                                                                                 | Fail    |
| Button Shapes                | The deck, verb row and slot are already shaped glass. The system underlines the roster pill's initials, a harmless artifact.                                                                                                                                                                                                                                                                                    | Pass    |
| Hit targets                  | Keys 29.7x44 (375), 31.2x50 (390), 36.2x53 (440), like the system keyboard, but the 6 pt gaps between keys and the 6 to 8 pt gaps between rows are dead (the content shape is the key's own rounded rect; code reading). Verb keys 47.6 to 57.3 wide, pass. Clue list rows are 33 pt tall. Grid cells 21.5 / 26 / 29.3 at 15x15 and 15.4 / 18.6 / 21.0 at 21x21.                                                | Partial |
| Haptics                      | A real channel already: key tick (VoiceOver activation ticks too), word crossing tick, word complete thud, the double tick when a friend finishes your word, the completion pattern.                                                                                                                                                                                                                            | Pass    |

Not verified tonight: the dark ground under Reduce Transparency and Increase Contrast (the
simulator's appearance switch did not reach the app in my runs; the fix below covers both
grounds by token tests), and whether the five fan pieces that ride hidden inside the
direction bar stay out of VoiceOver (the automation tree shows them as unlabelled buttons;
the code hides them, so this needs a VoiceOver pass on device).

## The rules

Each rule is a pass/fail test. (unit) rules are unit tests on the macOS host; the rest
are judged on device with the setting applied.

| #   | Rule                                        | Test                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | **Prose follows the text size.**            | (unit) The clue, its tag, the rebus entry, the clue list rows and headers take their sizes from the system text size through one pinned table. At Large every value equals today's.                                                                                                |
| A2  | **Clue length moves nothing, at any size.** | (unit) For each of the 12 text sizes, every frame is a function of screen, safe area and text size only. The layout function still takes no clue. L1, L4, L5 and L6 hold at every size on the six reference devices.                                                               |
| A3  | **The board keeps a floor.**                | (unit) A 15x15 board's cells are 19 pt or larger at every text size on every reference device.                                                                                                                                                                                     |
| A4  | **Fixed controls show large content.**      | At accessibility sizes a long press on a verb key, REBUS, backspace or a toolbar item shows the Large Content Viewer, and lifting fires nothing a second time.                                                                                                                     |
| A5  | **Contrast floors hold in every mode.**     | (unit) Key labels are 7:1 or better against the key fill at rest, under Increase Contrast and under Reduce Transparency, on both grounds. Under Increase Contrast, clue tags and cell numbers reach 4.5:1.                                                                         |
| A6  | **VoiceOver can solve.**                    | Without touching the board, a VoiceOver user hears the clue, its length and pattern; moves by clue; switches direction; types and deletes; hears their word filled, a friend finishing it, a reaction, the vote and completion.                                                    |
| A7  | **Every control has a speakable name.**     | Voice Control: every interactive element has a stable name; the direction key answers to "Direction"; the slot answers to "Clue".                                                                                                                                                  |
| A8  | **A hardware keyboard solves.**             | (unit) Letters, digits, Backspace, Delete, arrows, Tab, Shift-Tab and Space follow the vectored key map (the same `vectors/v1/navigation` cases the web passes). Escape closes the fan or the clue list, topmost first, and with nothing open opens a rebus entry (`REBUS.md` R3). |
| A9  | **Every motion has a reduced form.**        | Under Reduce Motion nothing on the solve screen scales or travels unless a finger is driving it.                                                                                                                                                                                   |
| A10 | **Colour is never the only carrier.**       | (unit) Differentiate Without Colour turns on the outlined mark style, as Increase Contrast does.                                                                                                                                                                                   |
| A11 | **No dead zones, honest targets.**          | (unit) Key hit areas tile the deck with no gaps. The verb row and clue list rows are 44 pt tall or more. Grid cells are exempt: zoom, the verb keys, VoiceOver, Switch Control and the hardware keyboard are the paths that need no precise tap.                                   |
| A12 | **Announcements never flood.**              | (unit) Over the announcer's pure fold: at most one friend announcement per 5 s; never for squares outside your current word; never within 1 s of your own last key.                                                                                                                |

## Text size

### What scales and what does not

| Piece                                  | Rule                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clue in the slot, its tag, rebus entry | Scales, clamped at the first accessibility size (AX1) in place. The full size lives in the reader.                                                            |
| Clue list rows, numbers, headers       | Scales fully, no clamp. The list scrolls; nothing is budgeted. The number column widens with the type.                                                        |
| The reader (current clue, full size)   | Scales fully. It is the clue list's pinned first row once 17.4 opens the list over the keys.                                                                  |
| Letter keys                            | Fixed, as the system keyboard is. 21 pt glyphs already sit near body at xxLarge. 17.6's callouts are their large content.                                     |
| Verb keys, REBUS, backspace            | Fixed, with the Large Content Viewer.                                                                                                                         |
| Toolbar (time pill, share, roster)     | Fixed, as system bars are, with the Large Content Viewer.                                                                                                     |
| Board letters and clue numbers         | Scale with the cell, never with text size. Zoom (cells up to 72 pt, letters 48) is the board's answer; 17.7's close zoom stop is the low-vision path (below). |
| Check vote                             | The question is as large as its room lets it be and is never cut; the two answers go from 17 to 21 pt at the accessibility sizes.                             |

### The sizes

The slot maps onto the system's own text styles: the clue on Subheadline (15 at Large),
its step on Footnote (13), the tag on Caption 1 (12). The table is Apple's published
scale, pinned in code (`SlotTypeScale`) so the macOS test host computes the same numbers
as a phone. Line heights are measured with the slot's own face, ascent plus descent plus
leading, ceiled, exactly as `ClueSlotMeasure.lineHeight` does.

| Size       | xS  | S   | M   | L (default) | xL  | xxL | xxxL | AX1 | AX2 | AX3 | AX4 | AX5 |
| ---------- | --- | --- | --- | ----------- | --- | --- | ---- | --- | --- | --- | --- | --- |
| Clue       | 12  | 13  | 14  | 15          | 17  | 19  | 21   | 25  | 30  | 36  | 42  | 49  |
| Step       | 12  | 12  | 12  | 13          | 15  | 17  | 19   | 23  | 27  | 33  | 38  | 44  |
| Tag        | 11  | 11  | 11  | 12          | 14  | 16  | 18   | 22  | 26  | 32  | 37  | 43  |
| Line, clue | 15  | 16  | 17  | 18          | 21  | 23  | 25   | 30  |     |     |     |     |
| Line, step | 15  | 15  | 15  | 16          | 18  | 21  | 23   | 28  |     |     |     |     |

In the slot, sizes past AX1 render at AX1 (the clamp). The step rule is unchanged: large
phones show three lines at the clue size and never step; compact and standard phones show
two lines at the clue size and step once to three lines at the step size, a step that
only exists where the step size is smaller.

### The slot's height becomes a function of the text size

Today's heights are three lines plus air: 3 x 16 + 10 = 58 (compact), 3 x 16 + 14 = 62
(standard), 3 x 18 + 22 = 76 (large). The rule keeps that shape and lets the line grow:

`clueHeight(class, size) = 3 x line(size') + air(class)`, where `size'` is the size
clamped to AX1, the line is the step's on compact and standard and the clue's on large,
and air is 10, 14 and 22. At Large it reproduces today's 58, 62 and 76 exactly, so every
existing test and budget stands.

The slot stays constant across clues at any one size: the size is a setting, like the
screen, never content. Changing the setting re-lays the screen once, as rotation would.

### What the board gives up

The deck cannot move (L1 puts the home row at the system keyboard's), so the board band
pays for a taller slot, point for point. Slot height, then the 15x15 board's side and cell,
then the 21x21 cell:

| Size    | 375x667 slot / board / cell / 21x21 | 390x844 slot / board / cell / 21x21 | 440x956 slot / board / cell / 21x21 |
| ------- | ----------------------------------- | ----------------------------------- | ----------------------------------- |
| xS to M | 55 / 326 / 21.7 / 15.5              | 59 / 390 / 26.0 / 18.6 (snap 3)     | 67 to 73 / 440 / 29.3 / 21.0        |
| L       | 58 / 323 / 21.5 / 15.4              | 62 / 390 / 26.0 / 18.6 (snap 6)     | 76 / 440 / 29.3 / 21.0              |
| xL      | 64 / 317 / 21.1 / 15.1              | 68 / 378 / 25.2 / 18.0              | 85 / 431 / 28.7 / 20.5              |
| xxL     | 73 / 308 / 20.5 / pans              | 77 / 369 / 24.6 / 17.6              | 91 / 425 / 28.3 / 20.2              |
| xxxL    | 79 / 302 / 20.1 / pans              | 83 / 363 / 24.2 / 17.3              | 97 / 419 / 27.9 / 20.0              |
| AX1+    | 94 / 287 / 19.1 / pans              | 98 / 348 / 23.2 / 16.6              | 112 / 404 / 26.9 / 19.2             |

"Pans" means the 21x21 fit falls under the 15 pt legibility floor and the board fills its
band and pans, today's rule for oversized grids, which 17.7 replaces. The worst case is a
21x21 on the 375 pt phone at xxLarge and up; a 15x15 never drops below 19.1 pt (A3). Large
phones lose their full-width board from xLarge (the 9 pt shortfall misses the 8 pt snap
and L1 forbids the drop anyway), which leaves a 4.5 pt margin each side.

At AX1 the in-place clue is 23 pt (step) or 25 pt: about 27 characters a line on the
375 pt phone and 30 on the 440, so three lines hold roughly 75 to 85 characters after the
tag. Most published clues fit; the rest fade at the tail, and the fade is the cue for the
reader.

### Accessibility sizes: clamp in place, full size on demand

AX2 to AX5 ask for 30 to 49 pt. Weighed:

- **Scale in place without a clamp.** At AX5 on the 375 pt phone the step is 44 pt, a
  52 pt line, a 166 pt slot; the board falls to 215 pt (14.3 pt cells on a 15x15), under
  the floor. Rejected: it trades the puzzle for the prose.
- **The slot takes the keyboard's place while reading**, automatically at AX sizes.
  Rejected as the default: typing is half the job, and a deck that leaves and returns
  per clue is the instrument moving (L3). Kept as the reader's shape, on demand.
- **A different arrangement** (clue above the board, a two-pane landscape). Rejected:
  it forks the layout per setting and the hands lose the home row.
- **Clamp at AX1 in place, full size on demand.** Chosen. The slot holds three lines at
  AX1. A tap on the slot (today's gesture) opens the clue list, which 17.4 puts over the
  keys with the board still visible; at any size its first row is the current clue at the
  full requested size, wrapping freely and scrolling if it must. At AX5 on the 390 pt phone
  that is about 12 characters a line in a frame about 330 pt tall: five or six lines
  before it scrolls.

How the best apps handle the same squeeze, from what I know of them (not re-checked
tonight): Apple's keyboard and its bars do not scale and answer with key popups and the
Large Content Viewer; Maps lets its sheet content scale fully because the sheet scrolls,
and the map, its canvas, gives up the space, which is the board's role here; the NYT Games
crossword keeps its keyboard fixed, grows its clue bar modestly and sends long clues to
the clue list. Good Sudoku I could not check.

### The board for low vision

Cell glyphs are 24/36 of the cell (17.3 pt on a 26 pt cell) and numbers 10/36 (7.2 pt).
Scaling them with text size would collide inside the cell module, which is shared,
normative geometry. Zoom already reaches 72 pt cells. The proposal, for 17.7 to carry:
at AX3 and up the room opens at the close zoom stop instead of the fit, and the camera's
word framing keeps the current word in view. Until 17.7 lands, pinch zoom is the path.

## Contrast, transparency, colour

- **Solid keys.** Under Reduce Transparency or Increase Contrast the deck and verb row
  drop the clear glass for paper keys (`KeyMaterial`, built in a1): the board's own
  square as the fill, a 1 pt edge in a token of its own that clears 3:1 on the canvas
  (the line token is 1.4:1, too quiet for a control's boundary), ink labels. Studio: white
  keys, a 6B675F edge at 5.0:1, labels at 17.2:1. Observatory: the Moonlight slate square
  303640, a 6F747E edge at 4.05:1, labels at 10.2:1. The whole dress is one token set per
  ground (`KeyPaperTokens`), so the system keyboard's grey is a swap in one place. The
  verb row's hidden riders hide on paper as they do on the blur fallback, since only
  glass fuses. This is the considered solid fallback DESIGN.md section 4 promised.
  Unit-tested as token pairs on both grounds (`ContrastFloorTests`).
- **Quiet ink lifts.** Under Increase Contrast the `number` token (clue tags, cell
  numbers, list numbers and headers) resolves to an increased-contrast variant of at least
  4.5:1 on its ground: 5A564E on Studio (6.5:1 on the canvas; small digits render lighter
  than their ink, so the token sits well past the floor), ACB2BC on Observatory (5.7:1
  on the board square). At rest it stays as designed (2.7 to 2.9:1 on the light
  ground is a deliberate hush; the setting is the system asking for more). Built as a flag
  on the ground (`GridGround.withIncreasedContrast`), set once by the solve screen, so
  every reader of the token in the room follows with no call-site change; the grounds are
  still two.
- **Differentiate Without Colour** joins `BoardMarkStyle.effective`: the switch OR
  Increase Contrast OR Differentiate Without Colour. Yours is filled, theirs outlined, so
  the distinction survives without hue. Who is who stays the roster's job (name beside
  colour), and VoiceOver's (names in every announcement). The Settings switch shows the
  hold as it does for Increase Contrast: on and disabled. The catalog has a held line
  for Increase Contrast only, so under Differentiate Without Colour alone the switch
  shows the plain "on" explanation, which is true, until the owner approves a line of
  its own (`OutlineHold`).

## VoiceOver: a way to solve

### The model

Words first. The dynamic clue bar is the hub and moves by word; the board is the secondary
surface and moves by square; the keys type. Reading order: toolbar, dynamic clue bar, board,
letter rows, verb row (the slot sorts ahead of the board).

- **The dynamic clue bar** is adjustable. Label `Clue`. Value: number, direction and length,
  the clue, the pattern, the square you are on. Swipe up for the next clue, down for the
  previous (the verb keys' actions, the vectored next-word and previous-word rules).
  Double tap opens the clue list, as a tap does today. Custom actions: Switch to Down (or
  Across), Rebus, Clue list. Magic tap anywhere in the room speaks the slot's value.
- **The pattern** reads filled squares as letters and runs of empty squares as counts,
  spelled letter by letter, never as a word: `P, 5 blank, T, blank`. A full word reads
  its letters; an empty one reads `Empty`. A rebus square reads its whole value. While a rebus entry is open, the lens beside its
  square is an element after the board, valued with the entry (`design/solve/REBUS.md`
  R26, R27).
- **The keys** carry the keyboard-key trait, so VoiceOver's own typing style applies
  (standard, or touch typing: slide, lift to type). Each letter row is a container, so
  Switch Control scans rows before keys. The direction key's label becomes `Direction`,
  its value `Across` or `Down`.
- **The board**, first as one adjustable element: label `Board`, value the cursor square
  (row, column, its letter or blank, the two words it belongs to, a friend on it). Swipe
  up and down move one square along the current direction. Later, as a container of cells
  for touch exploration, rows as containers, double tap places the cursor.
- **Your typing.** Keys echo as VoiceOver speaks them. Filling a word announces it and
  the clue the cursor lands on. Delete announces the letter cleared. Nothing else speaks
  while you type.
- **Friends.** Only your current word: letters landing in it are coalesced over 2 s into
  one low-priority line, at most one line per 5 s, never within 1 s of your own key
  (A12). A friend finishing your word always speaks (it pairs with the existing double
  tick). Squares elsewhere and cursors moving are silent; the board's value has them on
  demand.
- **Reactions** speak at low priority, coalesced: one line per 3 s. The fan: activating
  React opens it and moves focus to the first emoji; the escape gesture closes it.
- **A check vote** keeps its pinned announcements (U10) and moves no focus and no key: a small
  pair at the end of the clue bar has the question as its label and both answers as actions,
  and pressing it shows the two keys. "Ten seconds left to answer" says what a falling face
  shows.
- **Completion** speaks at high priority and moves focus to the slot, now the Analysis
  door.
- **Priorities.** Announcements use the speech priority attribute: your own word at
  default, friends and reactions low (queued, never interrupting), completion high.

Built in a3: the slot (its value, adjust, the three custom actions, input labels, its
place ahead of the board), magic tap, the keyboard-key trait and row containers, the
direction key's stable name with its axis as the value and Voice Control's input labels,
the list rows read as "6 Across, clue" and the list headers as headings. Every spoken
string lives in `ClueSpeech`, pinned verbatim by `ClueSpeechTests` and built from
whole-sentence templates for localization. The board, your typing, friends, reactions,
completion wait for a5 and a8.

What the evidence covers. Unit tests pin every string and the pattern rules. On the
demo room, an in-app walk of the UIKit accessibility tree (the elements VoiceOver
reads, taken with XCTest attached so SwiftUI builds them; scratch code, not shipped)
shows the slot first, named `Clue`, adjustable, with the word as its value; the keys
with the keyboard-key trait; the direction key named `Direction` with its axis as its
value. It also found the two fan pieces riding inside the direction bar exposed as
unnamed buttons with `.accessibilityHidden(riding)` in place (walked with the modifier
moved last in the chain; the automation tree showed them before a3 too). The pieces now
carry an explicit accessibility representation, nothing for a rider, and the walk shows
them gone. XCTest's automation tree and its accessibility audit cannot settle questions
like that one: both also list elements VoiceOver never reaches (the slot's own hidden
clue text appears in both). None of these tools is VoiceOver: what is spoken, in what
order, the adjust gesture, magic tap, the typing styles and the headings rotor need a
VoiceOver pass on a device. The walk also found no element for the board at all:
VoiceOver cannot reach the grid today, which a8 answers.

### What is announced, verbatim

All copy follows `design/post-game/RETHINK.md` section 5: counts as digits, times as M:SS,
names for everyone else, no praise, no exclamation marks. The words live in
`copy/solve.yaml` and `copy/check.yaml`; the lines below show them in use.

1. Focus lands on the slot. 6 Across, 8 letters, P in square 1 and T in square 7, cursor
   on square 2:
   `Clue. 6 Across, 8 letters. The one who leaves the porch light on and waits up until everyone is home. P, 5 blank, T, blank. Square 2. Adjustable.`
2. Swipe up on the slot:
   `7 Across, 5 letters. Giver, no strings. Empty. Square 1.`
3. Touch typing the last letter of 6 Across; the cursor moves on:
   `S.` then `6 Across filled. 19 Across, 6 letters. Talk in circles at the dinner table. Empty. Square 1.`
4. Jules writes 2 letters into your word, then finishes it:
   `Jules wrote 2 letters in 6 Across.` and later `Jules finished 6 Across.`
5. Completion, in a room of three:
   `Solved together in 12:58.` (alone: `Solved in 12:58.`)

### What VoiceOver does not get, and why

- Direct touch on the deck (keys firing at touch-down under VoiceOver). It defeats
  exploring the keys, and touch typing already gives slide-and-lift speed.
- Per-cell announcements of friends' letters outside your word. That is the flood A12
  forbids; the board's value answers when asked.

## Voice Control, Switch Control, the hardware keyboard

- **Voice Control.** Stable names (A7) and input labels: the direction key answers to
  Direction, Across, Down and Switch direction; the slot to Clue and Clue list. "Type R"
  is deliberately not done: it needs a hidden text input and a second input path to keep
  in step with the deck. "Tap R" works today.
- **Switch Control.** Row containers for group scanning; the slot's and board's custom
  actions appear in the switch menu, so word and square movement need no swipe.
- **Hardware keyboard** (shipped in a4, #384). One map, the vectored one the web already
  runs (root DESIGN.md section 5): letters and digits place, Backspace and Delete clear
  and step back with the person's backspace-into-previous-word preference, arrows move
  one square along the axis or toggle across it, Tab and Shift-Tab move by word, Space
  clears and advances. Escape closes the fan or the clue list, topmost first; with
  nothing open, Escape or Insert opens a rebus entry. An open entry keeps the letter keys:
  letters and digits grow it, Return or Escape writes it and steps on, Space is held, and the
  arrows and Tab write it and then move
  (`design/solve/REBUS.md` R3, R11 to R13).
  Typing while the clue list stands over the keys (17.4) lands on the board and leaves
  the list open. Held Delete and arrows repeat on the deck's cadence (`KeyRepeat`, 17.6);
  a held Delete takes 17.6's held step, so it never crosses into the previous word.
  Cmd, Ctrl and Option chords, Enter outside a rebus entry and anything outside A-Z0-9
  go back to the system. The keys are read by a hidden UIKit responder by hardware key
  code (`HardwareKeyboardHost`), not SwiftUI's `onKeyPress`: every key is known by code
  on every layout and an unclaimed press goes back up the responder chain.
  `InputActions` gained the arrow and space entries over the engine's navigation; the
  vectors pin the behavior through the key map. Delete, Return and Escape could not be
  driven in the simulator (XCTest never delivers them as presses on iOS) and wait on a
  device pass, as does Full Keyboard Access (the room claims these keys while it holds
  first responder; the pass confirms an FKA user can still leave the board). Since
  2026-12-13 the same responder also publishes a frame over the deck to the system as the
  keyboard's, through an empty input view (`DeckClaim`, `apps/ios/DESIGN.md` section 4),
  so a Picture in Picture window rests above the deck. The deck itself is unchanged and
  stays on screen with a hardware keyboard attached, as it did: both type. A layout for a
  wide window may do without the letters then (`UX.md`, "The keys on a wide window").

## Smaller items

- **Large Content Viewer** on the verb keys, REBUS, backspace and the toolbar items
  (A4). Not on the letter keys: they commit at touch-down, so a long press would type
  before the viewer shows. If 17.6 moves commit to touch-up, letter keys join.
- **Reduce Motion residue.** The key press drops its 0.93 scale for the fallback's
  pressed tint; the vote count reveal crossfades.
- **Targets.** Each key's hit area grows by half the gap on every side, so the deck tiles
  with no dead zones, as the system keyboard does: 35.7x50 (375), 37.2x57 (390), 42.2x61
  (440). Clue list rows get a 44 pt minimum. The visuals do not change.
- **Check vote.** The question is as large as its room lets it be and is never cut; the two
  answers go to 21 pt.

## What ships, in order

Each PR is independently valuable and leaves the screen better than it found it.

| #   | PR                                                                                                                                                                                                                                                                        | Depends on  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| a1  | **Contrast floors.** Shipped. Paper keys under Reduce Transparency and Increase Contrast; the number token's increased-contrast variant; Differentiate Without Colour in `BoardMarkStyle.effective`; token tests (A5, A10).                                               | none        |
| a2  | **The slot follows text size.** Shipped (#385). `SolveLayout.make(screen:safeArea:textSize:)`, `SlotTypeScale`, the scaled step, tag and label column, the AX1 clamp; layout tests over 12 sizes x 6 devices (A1 to A3).                                                  | none        |
| a3  | **VoiceOver hub.** Shipped. The adjustable slot, its value and pattern (pure `ClueSpeech`, unit-tested), custom actions, magic tap, keyboard-key trait, row containers, the direction key's name, list rows read as "6 Across" with headers as headings (A6 in part, A7). | none        |
| a4  | **Hardware keyboard.** Shipped (#384). The vectored key map read by a UIKit responder by key code, `InputActions` arrow and space entries, Escape, the rebus field, held keys under 17.6's rule (A8).                                                                     | none        |
| a5  | **The room speaks.** A pure announcer fold (own word, friends, reactions, completion) with its throttles under test, wired to announcements with priorities (A6, A12).                                                                                                    | a3          |
| a6  | **Fixed controls.** Large Content Viewer, the Reduce Motion residue, gapless key hit areas, 44 pt list rows, the vote card cap (A4, A9, A11).                                                                                                                             | 17.6 merged |
| a7  | **The reader and the list at size.** The clue list's rows, numbers and headers scale; its first row is the current clue at full size (A1).                                                                                                                                | 17.4 merged |
| a8  | **The board for VoiceOver.** The adjustable board element, then cells as a container for touch exploration.                                                                                                                                                               | a3          |

Out of this sequence, for 17.7: the AX3 close-zoom opening.

## Deliberately not done

- Scaling the keys or the board's type with text size. The keys are the system
  keyboard's size on purpose (L1) and the board's type belongs to the shared cell
  module; zoom and the Large Content Viewer are the answers.
- Voice Control typing ("type R"), and direct touch under VoiceOver (above).
- A legible initial in the friend's corner puck under Differentiate Without Colour. It
  changes the shared cell module (root DESIGN.md section 10) and needs the web with it;
  the outlined style and the roster carry the distinction until then.
- A setting to mute friends' announcements. The throttle should make it unnecessary;
  revisit if a VoiceOver user asks.

## When this is accepted

`design/solve/UX.md` takes three amendments: L2 reads "functions of screen size, safe
area and text size only"; the device-class table's dynamic clue bar row becomes the formula
above (58, 62 and 76 at Large); and "Dynamic Type for the slot ... unscheduled" in its
queue points here.

## Open questions for the owner

1. **The board's budget at accessibility sizes.** Clamping the in-place clue at AX1 costs
   the board 36 pt of height on every phone (390x844: 390 to 348, cells 26 to 23.2). The
   alternative is clamping at xxxLarge (21 pt) and costing 21 to 24 pt, sending more clues
   to the reader. My pick is AX1. Either way the answer is one constant.
2. **The solid key's look under Reduce Transparency and Increase Contrast.** Proposed:
   paper keys (the board's white square, a hairline, ink). The alternative is the system
   keyboard's grey-on-grey. Paper keeps the deck in the board's family.
3. **Gapless key hit areas.** Invisible, matches the system keyboard, but it changes how
   the hardware-tuned deck (ID-4) feels at the edges of keys. Ship it with the rest of a6,
   or A/B it inside 17.6?
