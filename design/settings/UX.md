---
status: normative
---

# Settings: UX contract

Owner-ratified 2026-12-05, from the settings redesign session. This pins the experience
the redesign builds on iOS and web, with Android as the fast follow. Final strings live in
`copy/settings.yaml`; this document owns structure and behavior. The web UI is not a
visual spec for the native apps: the tree, the order, and the copy are shared, each
platform supplies its own joinery.

Mockups (the design canvas, three rounds; round 3's "Solving · Route + Swipe pad" board is
the chosen Solving page): https://claude.ai/artifact/TB9BFuZXW2aT2Qd3JxiQib

## Why

The old screens grew by wave, not by intent: identity, a Solving card from personal-settings
slice 1, a Reactions card from Wave 8.5, two full-width capsules for sign out and delete.
iOS and web ordered the same sections differently, the reactions editor had three commit
models on web, and some copy was false (the `banned` list in `copy/settings.yaml` says how). The redesign is one
tree, the same everywhere, built on two owner rulings:

1. **Ledger.** A native settings list. The root holds rows; each section is its own page.
   No custom cards where a grouped list row will do.
2. **Show the cursor.** A preference that moves the cursor demonstrates itself. A swipe
   threshold is felt, not explained.

## The tree

```
Settings
├── Profile            avatar + name (or "Add your name"; "Guest" for a guest)
├── Your plan          web and iOS, for an account with something that is counted; a section in place
├── Reactions          trailing: the five emoji
├── Solving            (no trailing value)
├── Live Activity      iOS, and Live Updates on Android; a switch in place, no page
├── Sound of a finish  iOS and Android: a switch in place, no page; web: a section
├── App icon           iOS only; trailing: the current icon's name and picture
├── Appearance         web: a section; iOS and Android: the Colours row, trailing: the theme painting now
├── Account            trailing: provider ("Discord", "Apple", "Email", "Hisbaan") or "Guest"
├── Privacy            opens the legal page (in-app Safari sheet on iOS)
├── Terms              likewise
└── Crossy 1.0 (12)    version footer, iOS and Android only
```

Groups on iOS and Android: Profile | Reactions, Solving | Account | Privacy, Terms, then the
version footer; iOS adds Your plan as its own group after Profile, Live Activity (Live Updates on Android) as its own group after Reactions, Solving, and App icon
as its own group after that. The sound of a finish is its own group after Live Activity or Live Updates. The root
carries no scope hints; each page states its own scope in a footer, because the root would
otherwise describe four scopes at once.

On iOS the Settings tab hosts its own `NavigationStack`; each row pushes. On web the tree
renders as one column (below).

### What syncs

| Setting                  | Scope                      | Store                                                               |
| ------------------------ | -------------------------- | ------------------------------------------------------------------- |
| Name                     | Account (`PATCH /me`)      | `users.display_name`                                                |
| Reactions                | Account (`PATCH /me`, D25) | `users.reaction_set`; guests included                               |
| Skip filled, end of word | This device / browser      | UserDefaults / localStorage (unchanged)                             |
| Backspace into prev word | This device / browser      | UserDefaults / SharedPreferences / localStorage                     |
| Skip finished clues      | This device / browser      | `nav.skipFinishedClues` / `crossy:nav:skip-finished-clues`, on      |
| Swipe sensitivity        | This device (touch only)   | UserDefaults (unchanged)                                            |
| Make room for cross-refs | This device / browser      | `board.makeRoom` / `crossy:nav:make-room`, default on               |
| Outline cursors, words   | This device (touch only)   | UserDefaults / SharedPreferences `board.outlinedMarks`, default off |
| Theme (web)              | This browser               | localStorage, now tri-state                                         |
| Sound of a finish (web)  | This browser               | localStorage `crossy:finish-sound`, default off                     |
| Sound of a finish (apps) | This device                | `finishSound.on` / `crossy.finish`, `sound`, default on             |
| Live Activity (iOS)      | This device                | UserDefaults `liveActivity.enabled`, default on                     |
| Live Updates (Android)   | This device                | `crossy.liveRoom.settings`, `wanted`, default on                    |

No wire changes. The backspace key (`nav.backspaceIntoPreviousWord` on iOS and Android,
`crossy:nav:backspace-into-previous-word` on web) landed with its engine rule, ahead of its
control. Every other store and key above already exists except the web theme's third
value. `board.outlinedMarks` (17.3) lives in the Solving store on both touch platforms,
`NavigationSettingsStore`, beside swipe sensitivity: every room already reads that store
live, so the switch reaches an open board on its next render.

## Pages

### Profile

A pushed page titled "Profile". Large avatar puck (roster vocabulary, the live initial
updating from the draft as on today's editor), then one row, "Name", that edits in place
with Save and Cancel. Footer: who sees the name. A guest sees the name "Guest", read-only,
and the guest footer. The provider line moves to Account; it is not repeated here. Name
validation, sanitizing, and error codes are unchanged (`docs/design/name-onboarding.md`).

### Reactions

A pushed page titled "Reactions". No title for the set: "Your five" is retired everywhere,
including accessibility labels ("Reaction 1, 🔥", never "Slot 1").

- **Stage.** The five emoji rendered as the room shows them, so the person edits the
  thing they will see. On iOS that is the keyboard's verb row standing open: the reaction
  key at the bottom left in its open face, the row beside it re-divided into five emoji
  keys, the letter row above it quieted for context (design/solve/UX.md, "The reaction
  key and its fan"). It is drawn from the room's own layout and key glass
  (`SolveLayout.fanSlots`, `KeySurface`), not a picture of them. Tap one to select it (an
  ink ring plus the room's highlight: the ink coat and the emoji's lift); the selection
  is the replace target. Android keeps its floating fan until Home Row reaches it (17.9).
- **Suggested.** A grid of house picks below the stage. A tap replaces the selected emoji
  and **saves at once** through `PATCH /me`. Picking an emoji already in the set swaps the
  two, so the grid never builds a duplicate (web's swap rule, now on every platform).
- **Any emoji.** The grid's last cell opens a sheet with one field on the system emoji
  keyboard, filtered by the existing spec (`ReactionSetSpec` / `reactionEmoji.ts`): one RGI
  emoji grapheme, newest grapheme wins.
- **Reset to defaults.** A row, shown only when the set differs from the defaults; sends
  `null`.
- Footer states scope (account vs guest copy). Errors render inline under the stage, keyed
  on the codes, never silent.

One commit model: every change saves on pick. No Edit, no Save/Cancel, no "Place".

### Solving

A pushed page titled "Solving" (one section of the column on web). Owner ruling 2026-12-19:
the page is organized by where the cursor goes, the same order on every platform, and each
section is led by the demo that shows it. The sections, the settings in each, their order,
defaults and copy keys are one manifest, `vectors/settings/solving.json`; each client renders
its page from its own registry, pinned to the manifest by a test (the manifest's README says
what adding a setting takes).

1. **Within a word**: the CROSS trace, then Skip filled squares, At the end of a word, Space
   switches direction.
2. **Between clues**: the clue hop, then Skip finished clues, Backspace into previous word.
3. **Touch** (iOS and Android): the swipe test pad, then Swipe sensitivity.
4. **Board**: the picture of the board making room, then Make room for cross-references, and on iOS and
   Android Outline cursors and words.

The page footer, per-device scope, closes the last section. Every switch is ink, never system
green, and reads at a glance on both grounds: on is an ink track with a knob in the card's
surface, off a faint track with a muted knob (iOS `InkSwitch`, apps/ios/DESIGN.md §5; Android
`SolvingSwitch`). A switch is its title and a
choice a segmented control, with nothing under them: a name that says what it does needs no line
(owner ruling 2027-01-01). Only Make room for cross-references has
one, which follows its value, and a switch that the system holds says why.

**1. Within a word.** The demo leads the section, above its controls:

- The **trace**: the word CROSS on a five-square strip, R and S prefilled, typing starting
  on the O. Arcs show where the cursor goes. In-word hops arc **above** the word (Skip filled
  squares); the end-of-word move arcs **below** (At the end of a word). Step numbers appear
  where order matters. No caption: the arcs say it.
  With Next clue selected, a detached "Next clue" square sits after the word and the final
  arc lands on it. On iOS the squares are the board's (its square tone, lattice and closing
  frame, on the room's canvas), and the cursor and word wear the marks the board draws: the
  tint by default, the outlined marks when the Board switch or Increase Contrast turns them
  on.
- **Skip filled squares** (default on).
- **At the end of a word**: "Back to first blank" (default, listed first) and "Next clue".
- **Space switches direction** (default off; owner ruling 2026-12-15). It never appears in
  the trace and never replays it. On iOS and Android Space reaches the board only from a
  hardware keyboard, so it is called Space bar switches direction there.

**2. Between clues.** Led by the **clue hop**: a 4 by 3 grid, three stacked across clues, the
middle one the full word HOPS, the cursor starting on the first square. Next clue runs until
the cursor reaches the third clue, arcing on the left of the grid row start to row start; then
Backspace runs once on its empty first square, sweeping back across the empty row to the S
(which it clears) or, staying put, drawing its number on the square. Numbered like the trace.

- **Skip finished clues** (default on; owner ruling 2026-12-19). On, Tab, Shift+Tab, End of
  word: Next clue and the clue swipes pass over clues whose squares are all filled; off, they
  take the adjacent clue, landing on its first empty square, or its first square (last on
  Shift+Tab) when it is full. Finished means filled: the client never knows correctness
  (INV-6). The rule is pinned by `vectors/v1/navigation/skip-finished-clues.json`.
- **Backspace into previous word**. Defaults follow the NYT player, on for mobile and off for
  desktop (owner ruling 2026-12-05): on for iOS and Android; on web, on when the primary
  pointer is coarse (`(pointer: coarse)`) and off otherwise, resolved in the client store
  when nothing is stored. A stored value always wins. The rule is pinned by
  `vectors/v1/navigation/backspace-previous-word.json`.

Motion, both demos: **still until touched.** At rest each demo is a finished diagram. Changing
a setting that steers a demo plays its keystrokes once (about 640 ms per step), then rests:
Skip filled squares and At the end of a word play the trace; Skip finished clues and
Backspace into previous word play the clue hop. Space plays nothing. A small Replay button,
the same above each diagram, replays it. Nothing loops. Under Reduce Motion there is no playback
and no Replay; the finished diagram is the whole design, so nothing is lost. Web speaks each diagram
through its label (`settings.solving.route.*`, `settings.solving.hop.*`); iOS and Android hide
the drawings from assistive tech.

Truth by construction: both demos are **computed from the real navigation functions**, never
hand-authored. Each platform runs its engine port (iOS through `BoardNavigation` into
`CrossyEngine`, web `@crossy/engine` directly, Android through `BoardNavigation` into
`:engine`): the trace runs `typingAdvance` over a synthetic one-row grid with a second clue
for the Next clue landing, passing whether each typed square already held a letter; the clue
hop runs `tabTarget` and `backspaceTarget` over its 4 by 3 grid. A unit test per platform pins
the drawn steps for all four combinations of each demo's two switches.

**3. Touch (touch platforms only; not rendered on web).** The swipe test pad, then the
three Swipe sensitivity presets.

- The **pad** (about 326 × 164 pt) draws the classifier's accept regions at true size
  around wherever the finger lands: the clear center is the travel floor, the four shaded
  wedges are where a swipe counts (left and right: previous and next clue; up and down:
  switch direction), the gaps between wedges are "too diagonal". The pad assumes an Across
  clue.
- The person swipes on the pad. A trail follows the finger. On lift, the wedge that
  counted lights, a verdict line reads the outcome, and **each preset segment shows
  "Counts" or "Ignored" for that same swipe**, so the person picks the preset that matches
  their hand. A swipe rescued by flick assist draws its predicted carry as a dashed line
  and says so.
- Truth by construction: the pad calls the **real classifier and tuning**
  (`SwipeClassifier` with `SwipeSensitivity.tuning`, including flick assist on the real
  predicted end translation with the 2x cap). No duplicated thresholds.

**4. Board.** Its own short section, headed "Board", so it reads as about the board and not
typing.

**Make room for cross-references** (every platform; on by default) turns the rule in
`design/solve/SALIENCE.md` on and off. Its picture leads the section. The picture is a diagram, not a
small screenshot, and it obeys the rule it explains: **one thing is seen first.** Off, friends; on, the
word the clue names.

- **What is drawn,** and nothing else: an empty 5 by 4 grid in hairlines, your square as a thin muted
  outline, three friends (a square lightly coated in their colour, a plain dot), the named word as one
  flat column with a small 5, and "See 5-Down" in small muted type over your square. No letters, no black
  squares, no ink frame, no initials, arrows or reactions. The facts are `vectors/settings/makeRoom.json`.
- **The picture pushes contrast further than the board,** in the same direction and the same colours:
  friends keep 30 percent (the board leaves 50), and the named word takes the full colour of your own
  square. Off, the word has the board's light tint, drawn strongly enough to be seen. Nothing moves that
  does not move on the board, and nobody vanishes. Blurred until only shapes are left, On leaves the
  column.
- **The switch moves the picture directly:** the press starts the change at once, from wherever the picture
  is, 200 ms on and 250 ms off. A press halfway turns it round.
- **Replay** plays arriving on the clue, once: your square lands, the clue appears and the word takes its
  light tint at once, and 300 ms later the board makes room. Off, the light tint is the whole of it.
  Its button is the one over the other two diagrams. At rest the picture is the finished one. Under
  Reduce Motion there is no Replay and the switch cuts.
- Changing the switch in a room takes effect at once (SALIENCE.md Y15). Stored on the device.

**Outline cursors and words** (touch platforms; 17.3) comes under it,
built like the Backspace switch, no diagram. Off by default: the board marks your square and word with a tint of
your color (owner ruling 2026-12-05, which reverted 17.2's outlines to an option). On:
the outlined marks (apps/ios/DESIGN.md §2).

- **Increase Contrast holds it on (iOS only).** With iOS Increase Contrast on, the board draws the
  outlined marks whatever was stored (one pure function: the switch OR Increase
  Contrast). The row shows that truth: the switch reads on, is disabled, and the
  line under it says why, for Differentiate Without Color too. The stored choice is untouched and returns when the system
  setting goes off.
- Changing the switch repaints an open room's board on its next render, no relaunch.
- Footer: the page footer, per-device scope, closes this last section.

Android has both mark styles and the switch; it has no app-readable Increase Contrast
equivalent across its supported versions, so the switch alone decides there and the
"held by the system" line never renders (`apps/android/PARITY.md`). Web's Board section has only
Make room for cross-references.

The page runs a little past one screen and scrolls. That is accepted.

### Live Activity (iOS), Live Updates (Android)

Owner ask 2026-12-13: the Live Activity can be turned off from Settings. One switch,
"Live Activity", in its own group on the root, after Reactions, Solving and before
Account; footer "Follow the solve from your Lock Screen." It sits on the root, not on a
page, because one switch does not earn a push, and not inside Solving, whose page is how
the cursor and the board behave in the room: the island is what a room does after you
leave it. Per device, never the account: an island lives on one phone's Lock Screen.

- **Default on**, so a device that never touched it keeps its island.
- **Off**: leaving a room starts no island. Turning it off while one is up ends it at
  once and unregisters its push token, so the server stops pushing to it.
- **On**: nothing starts then; the next time you leave an open room it behaves as before.
- **Off in iOS Settings** (Settings > Crossy > Live Activities): iOS wins. The switch
  reads off and is disabled, one line under its title says it is off in iOS Settings,
  and an "Open iOS Settings" row opens Crossy's page there. The stored choice is
  untouched and returns when iOS allows it again (the Board switch's Increase Contrast
  pattern).

One pure gate (`LiveActivityGate`) resolves the stored choice with iOS's switch; the
row draws it and the island's controller starts only through it.

On Android the same switch is called Live Updates, Android's own name, and rules the notification that
keeps a room somebody has left. The same three states, with one more way to be off: a phone whose person
has not been asked about notifications yet. The switch then reads off, and turning it on brings Android's
question.

### Sound (iOS and Android)

One switch, "Play a sound when you finish a puzzle", in a group of its own on the root, in place as the one above
is (`design/post-game/ENDGAME.md` section 5.11). On until somebody turns it off, and this device's alone. It has
no line under it and no footer. Turning it on plays the piece once, softly.

### Your plan (iOS)

What the web's section says (below), as a group with a header: the plan's name in a row, then a row for
each thing that is counted. A section of the first page and no page of its own, because there is one thing
to read and a row that led to it would have to say most of it.

- **The squares are buttons where a puzzle stands**, spoken as Open and the puzzle's title. The rest are
  silent: how many are left is said over them.
- **Reading the section closes the card** that says the plan is now Deluxe, on every device.
- **From the page where a puzzle is asked for**, the line that one is left, and the line that says when
  another can be asked for, open Settings with the section in view. Done goes back to what was typed.
- **The card** stands over the tabs on Rooms and Puzzles alone, after any invitation (`PlanCardPlace`). The
  name is written once by its pen and the rings open after; under Reduce Motion the card fades in whole.

### App icon (iOS only)

Owner ask 2026-12-14: a selector for the alternate app icons, Crosstopher in other rooms. A row
on the root, its own group after Live Activity, with the current icon's name and a small picture
of it trailing; it pushes a page titled "App icon". Hidden on a device that cannot change its
icon.

- The page is not a list of rows: the icons stand on the canvas two to a row (one at the
  accessibility text sizes), large, at the Home Screen's shape, each with its name under it.
  The default, Studio, comes first. The pictures follow the appearance, so dark mode shows the
  dark icons.
- The current icon wears an ink ring concentric with its corners. A tap on another moves the
  ring there at once and asks iOS for the change; iOS answers with its own alert and the page
  adds nothing to it. The ring glides between icons, or fades under Reduce Motion. A tap on the
  current icon does nothing.
- If iOS refuses, the ring goes back and one line says the icon didn't change.
- No footer. Per device, never the account.
- VoiceOver reads each icon as a button by its name, the current one selected.

The list is data (`AppIconCatalog.all`); the art and how to add a room are in
`docs/design/logo/app-icon/README.md`.

### Appearance (every client)

**Light or dark**: System, Light, Dark. System, the default, keeps tracking the device's
setting live (`prefers-color-scheme` on the web). On the web the account menu's quick toggle
stays and writes an explicit Light or Dark. On iOS and Android the choice is stored on the
device and repaints the app in place, no relaunch; the Live Activity, widgets and the app
icon keep following the system.

**Colours by day** and **Colours by night** pick the look for each mode apart: the day theme
paints light mode, the night theme dark mode. Studio is the default for both. A choice made
before the split reads as the same theme for both. A night-only theme (OLED, Dusk) is listed only
under Colours by night. Hidden themes are carried but listed only on a device that has
unlocked them (a per-device flag beside the choice, off by default). Each is stored per
browser or per device under its own key, so the quick toggle never changes them
(`apps/web/TOKENS.md`, "Palettes").

The web's Appearance section holds three rows: Light or dark, Colours by day, Colours by
night. With Light or Dark set, the Colours row that applies comes first; with System, day
first.

iOS and Android carry a Colours row naming the theme painting now. It opens the Colours page:
Light or dark first, then Colours by day and Colours by night, each a list of its themes with
a swatch of the paper, the current one checked. With Dark set, by night leads; otherwise by
day. Both lists are always on the page. The looks and the floors they meet are one contract
for all three clients (`vectors/themes`).

### Account

A pushed page titled "Account".

- **Signed in with Discord** (Apple, Email, Hisbaan; "Signed in" when unknown). Web must
  plumb the provider into the session from Supabase `app_metadata.provider`; until then it
  shows "Signed in". A guest sees "Guest account" and the guest explanation.
- **Sign out**: a plain row, its consequence in the group footer (guest variant included:
  a guest cannot sign back in).
- **Delete account…**: its own group at the bottom, destructive red text, never a filled
  red button or a capsule. It opens the system confirmation (iOS `confirmationDialog`,
  web Dialog). Its body names what goes for everybody, and the Studio, Slop and crews to whoever
  has them (`vectors/settings/deleteAccount.json`). Its last sentence covers the rest and names nothing. "The solver who joined first" is what
  `succeedHost` does (it orders solvers by `joinedAt` ascending,
  `apps/api/src/identity/succession.ts`). In flight: a spinner, label unchanged. Failure
  renders inline under the row, retryable, never silent. The failure line never claims
  "Nothing changed": the API commits the tombstone before the vendor call, so a failure
  can leave a partial deletion that a retry completes.

## Web: one column

`/settings` renders the whole tree as one scrolling column (max width about 38rem) with a
plain section index beside it on wide screens: Profile, Plan, Reactions, Solving, Appearance, Sound,
Keyboard, Account, then Privacy · Terms. Each section is a heading plus rows in the page grammar
(label and explanation left, control right, the dashed rule between rows).

**Your plan** is there for an account with something that is counted (PROTOCOL.md section 12f): the
plan's name, and for each thing how many are left, when the count resets and a square for each. A
puzzle's square holds the puzzle's own black squares and opens the room; one that was stopped is black;
an open one is empty on Regular and has a ring on Deluxe. With more than ten in a window, or a thing that
makes no puzzles, a bar stands for the squares.

The column is the page's one scroller, inside the panel like home and Puzzles: the app
sidebar and the panel's sidebar toggle never move. Beside the column the index holds still
while the sections scroll (owner ruling 2026-12-06, replacing "never sticky"), and a
deep-linked heading lands level with it. A window shorter than the index scrolls the index
on its own, so every link stays reachable. On phones and narrow windows the index wraps
above the column and scrolls away with it.

- Profile: avatar, name in the display face, "Signed in with …" beneath, an inline Edit
  (no push navigation inside the page).
- Reactions: the five as the tray strip with the `!` and `?` keycaps on the first two.
  Click one to open a popover anchored to it: Suggested grid, the free-entry field ("Use"
  commits), Reset to defaults. Saves on pick, like iOS.
- Solving: Within a word and Between clues, each a quiet sans subheading over one card, the
  demo at the card's head and its settings below in the row grammar (same truth-by-construction
  rule, same still-until-touched motion and `prefers-reduced-motion` behavior), then Board. No Touch
  section.
- Appearance: System / Light / Dark segmented control.
- Sound: one switch, Play a sound when you finish a puzzle, off until somebody turns it on
  (`design/post-game/ENDGAME.md` section 5.11). Turning it on plays the piece once, softly: people hear what
  they turned on, and a browser wants a press before it lets a page sound.
- Account: Sign out and Delete account rows, as above.
- Signed out: Solving and Appearance still render (both local); the rest is replaced by
  "You're signed out."

## Out of scope

- Practice square (a playable mini on the Solving page): held as a possible later "Try it"
  page.
- New preferences (haptics, sounds, notifications), a guest sign-in path from Settings,
  reordering reactions, a web build stamp. The iOS Live Activity switch and App icon page
  (above) are the deliberate exceptions, owner asks of 2026-12-13 and 2026-12-14.
- Renaming the Settings tab.

## Acceptance

- The tree, order, and strings match on iOS and web (Android on its follow).
- The Solving trace and swipe pad are driven by the real navigation function and real
  classifier, each pinned by tests across every preference combination.
- Reduce Motion (iOS) and `prefers-reduced-motion` (web) render the still diagram with no
  playback.
- Both grounds walked on every page; VoiceOver labels name emoji and controls without
  "slot".
- No retired string survives in the shipped copy: the catalog lint enforces the `banned`
  list in `copy/settings.yaml`. The Profile row never shows "Signed in" in place of a name.
