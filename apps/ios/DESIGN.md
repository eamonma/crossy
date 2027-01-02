---
status: descriptive
verified: 8eced56
---

# Crossy iOS Design Language

Status: draft 1, for owner review. Date: 2026-07-09.
Companion: `apps/ios/EXPERIENCE.md` (product vision, flows, screens, copy).

**Scope and precedence.** This document owns the look and feel of the app on iPhone and
iPad: visual identity, materials, motion, haptics. Where things stand in an iPad's window is
`design/solve/UX.md`'s ("A wide window"). It owns no semantics. Wire behavior,
navigation, and store reconciliation are owned by `PROTOCOL.md` and `vectors/`;
architecture and the cell-module rules by the root `DESIGN.md` (sections 10, 12).
Where this document cites those rules it links, never restates. The web client is a
sibling implementation and not a visual reference (owner decision, 2026-07-09).

## 1. Thesis

Crossword apps inherit the newspaper: ivory page, ink grid, a hush. Crossy's product
bet is the room, so the iPhone app is built like an instrument in that room. The
instrument, grid, type, chrome, is precise and nearly colorless. The color is the
people. Every saturated pixel on screen is somebody: a cursor, a flash, an avatar, a
finished grid revealed as a mosaic of who wrote what. An empty room is quiet. A full
room glows.

The law, stated once and enforced everywhere: **paper below, glass above, people
between.**

- **Paper** is the board: solid, matte, high-contrast. Every fact lives on paper.
- **Glass** is everything you hold: bars, sheets, keys, the Dynamic Island. One
  continuous material that morphs instead of transitioning.
- **People** are the only color in the system. Paper records their letters; glass
  borrows their light; neither ever owns a hue of its own.

**Themes.** A theme (Settings, Colours: Studio, Crossy pink, OLED by night, and two hidden
until unlocked) may tint the grounds and the paper, never the ink, the gold or the people. Its
tint stays pale enough that every player colour is still the loudest thing on screen and as far
from the paper as on Studio's; `vectors/themes/floors.json` measures that for every theme in
each mode it offers.

## 2. Paper: the board

The grid is a `Canvas` renderer, solid and high-contrast on both grounds; Liquid
Glass never touches it (root DESIGN.md D06). Cell-module geometry is already
normative: clue number top-left, teammate presence anchored bottom-right, direction
arrow top-right, count-badge collapse, background precedence (root DESIGN.md
section 10, Wave 2.1d). This document adds no geometry, only surface treatment.

Paper holds: letters, clue numbers, circles and shading, check marks,
cross-reference highlights, conflict flashes, the completion mosaic. Grids up to the
25x25 ingestion cap must render legibly; past comfortable glyph size the grid pans
and zooms under the standing chrome.

**The completed Analysis word loupe** (owner ruling 2026-07-16, PR #287) retired with
the Analysis panel (root ROADMAP 18.5.6). It was one clear capsule over the settled
mosaic's current answer, drawn from two hairline rims and a faint specular field
because the system clear-glass shader lensed the letters beneath it; recorded here in
case a later surface wants glass over paper again. Every grid keeps the solid-paper
treatment.

**The board is full-bleed** (owner ruling 2026-07-10). The canvas fills the solve
screen from the screen's top edge to the key deck's top edge; the room bar and the
clue bar float over it as glass. The deck is the one hard boundary: the board never
runs under it (ID-4, the deck sits over solid canvas). Because the bars float, the
camera, not the layout, keeps content readable: the clamp treats the room bar and
the one-line clue bar plus feather as standing insets (a fitting board centers
between the bars; a panned board rests its first row just below the room bar and
its last just above the feather, the scroll-inset grammar), and a wrapped clue's
taller bar rescues only the selected cell, panning it clear on the chrome spring,
never during a live pinch or drag. The standing insets are built from constants, so
clue length can never move the board: that is the point of the whole arrangement.
Amended 2026-07-11 (the toolbar-adoption ruling, §4): full-bleed is a
TRANSPARENT item-bearing system bar floating over the board, not "no bar". The
board still bleeds to the top edge; the room bar's pieces ride the system nav
bar's items now. Constant-built still: clue length never moves the board.
Amended 2026-07-12 (owner device regression on the real backend, and its
correction): the board's standing top inset is the SYSTEM BAR'S HEIGHT, read as a
CONSTANT off the room's OWN container (its top safe-area inset, the band the
full-bleed board bleeds under), NEVER a reported bar-item frame. The first two
cuts derived the inset from a roomBar rect synthesized from the bar items' own
frames (first anchored on the pill, then on the back button). Both were wrong for
the BOARD: a live room mounts the board BEFORE any bar item's onGeometryChange
fires, so the reported-frame inset landed late, the grid sat high and DROPPED as
the frame arrived, the board moving, exactly what the law forbids. (The sim rig
missed it because it held the welcome while the frames already reported, so it
read 0 there.) Reading the inset off the container is layout truth, reported
before the first paint: the grid's top edge is at its final position on frame one
and never moves when the pill arrives (GridOcclusion.standing takes the constant
topInset; ConstantBoardInsetTests pins it; -pillArrivalLab proves it on delayed
timing). The synthesized roomBar rect (BarItemFrames.synthesizedRoomBar, back-
button-anchored) survives for the FACTS CARD's span and the CLUE-BAR MELT only,
both post-welcome when their own reported frames are live; the BOARD no longer
reads it at all.
Superseded in part 2026-12-05 (owner ruling, Home Row; `design/solve/UX.md` owns the
layout now): the board no longer runs to the deck's top under a floating clue bar. One
pure layout function (SolveLayout) gives the board its own band between the toolbar
and a constant dynamic clue bar, so no chrome covers a cell at rest and the feather is gone.
The constant-built law above survives in a stronger form: the board's frame is a
function of screen size and safe area only. A board panned past fit may still draw
under the transparent toolbar until the zoom model lands (queued).
Amended 2026-12-30 (the owner on a phone: "zooming in, we used to have the grid appear under
the clue bar (but this seems to have disappeared"): a zoomed board is drawn under the dynamic clue bar
again, to the deck's top and never under a key. The band still sets where the board rests and
how far it pans, so nothing at rest is covered and nothing moved. A veil under the slot's glass
keeps the clue readable, and the board fades into the canvas in the gap above the keys
(`BoardFoot`; `design/solve/UX.md`, "The board past its window").

**Camera framing frames the word, not the cursor** (PR #199, 2026-07-12). On a clue
change the camera frames per axis by whether the WHOLE current word fits the
unobstructed window (the standing-inset window of the full-bleed board), never by
where the cursor sits: a word that fits is brought fully into view, its across axis
and down axis judged independently, so the answer reads whole. A word too wide (or
too tall) for the window falls back to single-cell follow on that axis, tracking the
cursor. The clue-bar keep-clear rescue stays single-cell: a wrapped clue's taller bar
pans only the selected cell clear (above), never the whole word. (Retired 2026-12-05,
Home Row: the dynamic clue bar no longer covers the board, so there is nothing to rescue.)

**The board makes room** (owner direction 2026-12-20; `design/solve/SALIENCE.md` is the rule,
`vectors/salience/` pins it). While your clue names another clue and a friend is on the
board, friends' marks and the stickers give up half their strength, and the entry it names
takes your color at 0.20 in both mark styles, up from 0.07: louder than your word, quieter
than your square. Pencil on it deepens only as far as 4.5:1 needs. In the outlined style a
friend's ring stands and only the hairline round their word steps back, unless every square
of that word is forward. Three pure pieces decide (`Salience`, `SalienceClock`,
`SaliencePaint`); the grid tells the clock and paints the answer, and draws extra frames
only through the two legs. `BoardLayer` gives every layer the board paints a tier, and each
paint call names its layer, so a new mark fails a test until it has one. A call to the room
(`BoardDuck`) is separate and goes deeper; the deeper wins. The grid takes `makesRoom`, the
Solving page's Make room for cross-references switch (`board.makeRoom`), on by default. In the clue list, a row your clue names says so (`ClueSpeech.listRow`, Y20).

**A maker's picture on the board** (root DESIGN.md D51; PROTOCOL.md section 12, "A picture on the
board"; `Sources/CrossyUI/Pictures/`). It lies over the bare squares, black ones included, and under
everything else the board draws. A square with anything of its own on it, your word or a friend,
is painted solid over it, and a called word lies on paper, so every coat above keeps the contrast
it was given. The website's rule keeps a letter readable: a veil of the open squares' own colour,
only as strong as 4.5:1 needs on the ground in use, and a rim round what is written. The canvas
draws it through the board's camera, so it cannot lag behind a pan or a pinch.

- It is read, opened and measured once, off the main thread, into no more pixels than the closest
  zoom shows (72 points to a square). A letter finds the rims of its own row again and nothing else.
- The bytes stay on the device by hash (`PictureShelf`, 48 MB, the oldest used go first) and are let
  go of at sign-out. The board is drawn before they come, and stays plain when they do not.
- Plain grid, on the facts sheet of a room whose puzzle has a picture, takes it off this device.
  VoiceOver has the maker's words as the board's value either way.
- One that passes the grid can be seen whole (`BoardLimits`, the same section of `UX.md`). As the
  board steps back, what passes its edge draws in, since that is where everyone stands.
- A finished board leaves it out. A moving picture shows its first frame.
- To try it with no server, a debug build opens four made-up ones with
  `crossy://debug?boardPictures=1`.

**Board marks: tint by default, outlines on request** (owner ruling 2026-12-05,
17.3). #366 shipped "cursor by shape" (below) as the only grammar. Seen on a phone,
and after a workshop of ten alternatives, the owner reverted it: "I think we should
revert to the original, just with the accessibility mode as an optional setting. These
board marks all look busy." So the board has two mark styles (BoardMarkStyle), one
draw pass:

- **Tint, the default**, the pre-#366 board exactly: your cursor is your color at
  0.32 over the square, your word at 0.14, no strokes. A friend's square takes their
  color at 0.12 under the direction arrow and corner puck; no ring, no word mark. The
  cross-reference mark is 0.07 in both styles.
- **Outlined**, the #366 grammar unchanged, on when the person turns on Outline cursors
  and words (Settings, Solving, Board; per device) or whenever iOS Increase Contrast is
  on, which is the system asking for exactly this. One pure function decides
  (`BoardMarkStyle.effective`: the switch OR Increase Contrast); the Settings switch
  shows that effective value and is disabled while the system holds it on.

The dark board tones below were never in question and stay for both styles. Bone ink
keeps WCAG's 4.5:1 text floor on every tint coat for all twelve roster colors on both
grounds (BoardContrastTests). On the dark board the cursor coat is the tightest:
green 5.3:1, gold 5.4:1, sky 5.4:1, violet 5.4:1, pink 5.6:1, teal 5.8:1, slate
6.2:1, orange 6.3:1, blue 6.4:1, brown 6.4:1, plum 6.6:1, red 6.8:1 (Moonlight
board); the word coat is 7.7:1 or better and a friend's square 8.0:1 or better. On the
light board every coat is above 10.0:1.

**The outlined style: yours is filled, theirs is outlined** (owner direction
2026-12-05, "cursor by shape, dark board contrast"; optional since 17.3). Tint alone
was faint on the old Observatory board and weakest for gold and slate on bone, and a
friend's cursor was a tint too, hard to tell from yours at small cell sizes. This
style carries meaning in shape, so it reads in a greyscale screenshot and for every
roster slot:

- Your cursor: a 0.40 coat of your color plus a 2.5 pt inner rim.
- Your word: a 0.10 coat plus one 1.25 pt outline round the whole run (one rect,
  never per-cell borders that double up), so the word is one object and its axis is
  plain.
- A friend's cursor: a 1.5 pt rim in their color, no coat, with the direction arrow
  and corner puck as before. The wire cursor carries a direction, so their word gets
  a 0.5 pt hairline in their color, no coat. A friend on your square rings inside
  your rim.

Rim widths are screen points, held constant across zoom and capped at an eighth of
a cell. Every rim lands inside its run and steps inside the closing frame at the
board's edge (GridOutline). A rim is a non-text indicator, so it clears WCAG
1.4.11's 3:1 against the square and against your word's coat for all twelve roster
colors on both grounds; where a color falls short (orange, pink, gold, green
and sky on a light ground) the rim deepens toward ink in 1% steps, only as far as the
floor needs (GridGround.rim, BoardContrastTests). The teammate level keeps its place in the
background precedence and paints the bare square in this style.

**Attribution at rest (ID-1, adopted 2026-07-10).** Letters are always ink; the
only person-marker on the board at rest is the presence puck in the cell corner. A
writer's color appears in motion (the flash, a cursor) and at completion (the
mosaic), both kept for now and each muteable by a single constant, pending the
owner seeing them on device. Scarcity is what makes the mosaic land.

## 3. People: the only color

Identity color is a deterministic FNV-1a hash of `user_id` (root DESIGN.md
section 8). The hash is fixed; the palette it indexes is ours to curate, and that
roster is the brand. Twelve colors, tuned to hold on bone and on void, distinct at
12 px in the corner of a cell:

| name   | light ground | dark ground |
| ------ | ------------ | ----------- |
| violet | #8B68E8      | #C0A8FF     |
| orange | #F56C2A      | #FF7C00     |
| teal   | #01887E      | #16C2A5     |
| pink   | #E5619D      | #FF8CC0     |
| gold   | #C29C0C      | #E9B12C     |
| blue   | #0A6ADB      | #5295FE     |
| green  | #599D33      | #93C850     |
| brown  | #98551B      | #B98963     |
| plum   | #883498      | #C56ED6     |
| sky    | #37A5D3      | #68C3ED     |
| red    | #D32C3B      | #FC596C     |
| slate  | #485570      | #9698BA     |

The values may be tuned, and then every client's copy moves with
`vectors/identity/roster.json`; the structure (12, paired per ground, hash-indexed) does
not move. No two are closer than 0.12 in OKLab on either ground, a test on the vector. An
initial on a person's color is the paper's tone, white by day and dark by night, or ink on
the three too light for white (orange, gold and sky by day): `GridGround.initialInk`, 3:1
or better. One constraint from
the root DESIGN.md section 8: identity color is stable across devices, sessions,
and clients, so the same user must resolve to the same roster slot on web and iOS.
This roster is therefore a cross-client contract: proposed here, to be ratified with
the web workstream and then owned by shared ground, not by either client. The violet is lifted
from PROTOCOL.md section 4's example participant and is the owner's default self
color in mocks, nothing more; your color is whatever the hash says.

A photo keeps a rim of its person's color on every small face (`PersonRim`), in the app
and on the Live Activity, so a photo never hides whose color is whose. A person can take
another color while the puzzle is being solved (PROTOCOL.md section 12g), and the room, the
cursors and your own square repaint at once.

Color appears at: cursors, direction arrows, avatar pucks, conflict flashes,
presence glints (section 4), count badges, the mosaic, and everyone's place when the board
is stepped back. Nowhere else. Chrome
interactive states are achromatic (weight, size, and specularity carry emphasis).

## 4. Glass: the chrome

One continuous material with two registers, used semantically:

- **Frosted, standing**: chrome that persists over the busy lattice and must stay
  legible. The room bar, the clue bar, sheets.
- **Clear, momentary**: glass for events. The rebus lens; the completion beat when
  all chrome clarifies for one breath while the mosaic tints the paper.

A message that passes is neither. It is read once, over whatever is behind it, so it lies
on solid paper with a hairline and a soft shadow (`NoticePaper`), day and night, and does
not clear with the chrome: the line that says who is calling, and a heading that has come down to the top of its page (below).

**In place.** What a press came to is said where the press was (`InPlace/`). Nothing on
the page moves for a message or for its going, and no message is queued behind another.

- **The place.** The thing that was pressed turns over: a note, an invitation, a crew's
  picture, a row, a button. Where that has gone, or nothing was pressed, the heading of the
  page says it: the title, and in a room the clue bar. A title that is scrolled away comes
  down on paper; so does the word of a finished room, which has no clue bar.
- **The time.** Eight seconds with Undo, five for a failure, three otherwise, and it stops
  under a finger or the focus. Each message has its own Undo and its own time. The time
  runs wherever the person goes, so coming back finds the message.
- **The space.** A thing that has gone leaves its space blank until the page is scrolled or
  left.
- **The type.** A message is set as the words it stands in for: the note's 13 pt semibold,
  a crew's name, the page's 14 pt sentence, the clue. Undo has the size and weight of its
  message in the quiet ink, as Dismiss has, on 44 points.
- **In a room** the clue comes first (`design/solve/ASKING.md` A27). The first press gives the clue back: a
  key, a square, an arrow, a swipe, or the words themselves. A dismissed clue never takes the bar: its Undo is
  small at the end from the start. An Undo that is still open, or a failure, stays small at the end of the bar. Somebody calling the room has the bar first.
  The newest message has the words. A crew about to be invited waits under a newer one with
  its time stopped, and is there again after it.
- **Anything new** calls `Places.post` with a place. There is no line over the tabs and no
  capsule under the room's bar to put it in.

The standing pieces:

| piece        | register | notes                                                            |
| ------------ | -------- | ---------------------------------------------------------------- |
| room bar     | frosted  | a cluster: a back button (circular standing glass), time (weather dot, reconnect countdown, the ambient clock; always tappable; sealed with a quiet check at completion, the bare frozen clock after an abandonment), players (pucks, overflow count) |
| clue bar     | frosted  | the dynamic clue bar (2026-12-05, Home Row, `design/solve/UX.md`): constant height per device class, all text, the label run in at a fixed position, one type step from 15 to 13 pt on compact and standard phones; previous and next moved to the deck's verb row. Supersedes the breathing bar (owner ruling 2026-07-10, the ClueFitLab verdict) and the feather it floated on |
| sheets       | frosted  | clue browser; a custom overlay panel (SP-i1), a morph target below. The roster and the share pill ride system menus instead; the facts card is a plain system sheet (RoomFactsSheet, PR #203; the earlier metaball note superseded, §4 amendment 2026-07-12) |
| key deck     | clear    | interactive pucks over solid canvas, never over the grid (ID-4); four rows since 2026-12-05: three letter rows at the system keyboard's height and a verb row (reaction key, previous, direction bar, next) in the space bar's place, the arrows 1.7 times the reaction key and the bar the rest since 2026-12-06 (`design/solve/UX.md`) |
| two keys     | clear    | the key deck while the room asks whether to check its puzzle: Keep solving and Check puzzle in the letters' material, with a socket between them for the person's own face. The glass does not answer a finger; the key's colour does, in the key's shape (`design/check-vote/UX.md` U11) |
| rebus lens   | clear    | momentary, standing beside its square off the word being solved, ringed in the cursor's gold (`design/solve/REBUS.md` R6). Replaces the interim field in the dynamic clue bar's frame |
| island       | system   | the room condensed; shares capsule geometry with the room bar    |

**The room bar is a cluster** (owner ruling 2026-07-10). Three small standing
pieces in the compact-toolbar register, not one bar: a back button leading
(circular standing glass, the room's way out), the time pill, and the players
pill. The leading pill retired the same day (owner ruling 2026-07-10): the
room name lives in the facts card now, and the weather moved into the time
pill, which carries the room's vital signs in one place, status dot, reconnect
countdown, ambient clock. The time pill is always tappable, because the time
pill is the room's facts: mid-solve it opens the room-facts card, at
completion the same surface is the stats card (ID-2 unchanged). On iOS 26+ the
back button and the time pill share one GlassEffectContainer with spacing held
below the metaball threshold (SP-i1, section 10: container spacing fuses
adjacent glass), so the pieces stay separate objects at rest; the players pill
stands outside the container, because a Menu inside one breaks its morph on
26.1; below 26 the same layout renders as separate blur-material capsules, the
one-fallback rule below. The players pill shows only the people who are playing,
host or solver (owner ruling 2026-07-10): guests always seat as spectators
(PROTOCOL.md section 12), so a puck in the pill means solving, and guests leave
the top bar without a wire change. The menu behind the pill still lists
everyone, spectators with their quiet Watching word. A host's menu behind the
players pill offers to remove any other person from the room, one confirm
(`DELETE /games/{id}/members/{userId}`, the server enforcing host-only and
self-target refusal). The point is honest morphs: a morph-bearing pill is
its own rest surface, so a panel is always the pill reshaped, never a capsule
conjured out of standing glass. And the panel grows over the pill's own
footprint, top and trailing edges shared (the Mail-button rule, owner ruling
2026-07-10): the open surface covers the spot it grew from, it never hangs
beside a still-visible opener. The facts card grows leftward from the time
pill and can reach the back button on narrow layouts; an eclipsed back button
hands off for the card's life (PanelEclipse). Amended 2026-07-11 (the
toolbar-adoption ruling, §4): on the Rooms→room seam the hand-drawn cluster
retires and this piece set becomes the system nav bar's items (back leading, the
time pill then the players and share Menus trailing, a ToolbarSpacer between the
pill and the Menus). The register above holds unchanged; only the host changes,
from an overlay VStack to `ToolbarItem`s, so the push can goo them in place.

**Morph grammar.** Glass morphs; it never transitions. No modals, no new surfaces,
one piece of glass reshaped. SP-i1 pinned the implementation
(reports/spikes/sp-i1-glass.md): a morph is one persistent glass surface whose
frame and corner radius interpolate with gesture progress. The two-view
glassEffectID swap snaps instead of scrubbing (device recheck rides I2c), and a
system sheet presentation cannot morph at all, so every sheet below is a custom
overlay panel living in the room's own hierarchy. SP-i5 ratified this by owner
feel test on device (reports/spikes/sp-i5-detent-browser.md): the system detent
sheet is grow-then-swap, not the melt, and fuses the clue bar and the deck into
one surface; the ruling is the clue bar as its own glass over a separate deck.

Amended 2026-07-10, evening: the law above governs drag-scrubbed morphs, where
a finger owns progress. A tap-opened pill panel rides the system's own
presentation instead (the Mail mechanism). Frame study of Mail's menu at 60 fps
showed its goo is the glass shader blending two shapes' fields, soft-edged
mid-flight, unreachable by tweening one crisp surface; menus and popovers flow
out of the glass controls that present them (WWDC25 session 323). So the roster
is a Menu flowing out of the players pill, ruled on device against the Mail
reference, and the system owns its placement, stacking, and dismissal. SP-i5's
finding stands for sheets: a detent sheet still cannot melt.

Amended again 2026-07-10 (owner ruling): the MID-SOLVE facts card is a system
popover too, not a custom morph. A tap on the time pill while the room runs
presents a popover flowing out of the pill (the MorphLab variant C mechanism,
`.presentationCompactAdaptation(.popover)`), which hosts arbitrary content: the
facts, then a divider, then operations the API already supports (copy the
invite code, and the host's end-game, one confirm). The COMPLETION path does
not change: at completion the tap still summons the clock-rider morph stats
card (ID-2, the frozen clock inflating to the headline, content riding the
surface); the popover is the running room's surface only. The morph machinery
stays for that one surface, and the `timeHandedOff` yield now applies only on
the completion path. Container finding, proven on the Air sim before wiring
(MorphLab variant D): unlike a Menu, a `.popover` does NOT break inside a
GlassEffectContainer on 26.1. A popover presents on its own system layer above
the hierarchy and never morphs its glass through the presenter's container, so
its presentation is indistinguishable from an out-of-container reference and
the presenting cluster stays whole. The time pill therefore stays inside the
cluster's container (the roster's Menu still stands outside, because a Menu
does break there).

Amended 2026-07-11 (the timer-pill redesign; the owner disliked the popover's
callout and the terminal treatment on device). The mid-solve popover retires:
its arrow read as a balloon pointing at the pill, not the pill reshaped, which
breaks the morph grammar's one promise. The facts card is ONE morph for both
moments now: a tap on the time pill, mid-solve or terminal, inflates the pill
into the card on the chrome spring's walk (RoomChromeModel's settle; no drag
scrubs this surface, and nothing implicit animates it, SP-i1 untouched; the
walk is the below-26 path, the 26+ metaball ruling below). Mid-solve the card
carries the host's end-game under a one-point hairline, one confirm (copying
the invite code moved to the share menu, 2026-07-11); a terminal card carries
none: it is the record, not a control surface. The clock-rider retires with
the popover (the glyphs flying and rescaling from the pill to the headline
read as theater): the pill hands off whole, the surface grows clean, and the
card's content fades in late as one block, the browser-list rule, out early on
the pour-back. The `timeHandedOff` yield applies to every open card again. The
MorphLab popover findings stay recorded above for history; no surface rides
them now. The pill itself changes register at a terminal status: the weather
stands down (a finished room's connection is not a vital sign), completion
seals the pill with a quiet achromatic check beside the frozen clock, and an
abandoned room keeps the bare frozen clock. The swap is a crossfade on the
chrome spring, the pill's width settling with it, no overshoot (§7); Reduce
Motion cuts it.

Amended 2026-07-11 (two owner rulings on the chrome morphs, judged on device).
First, share ships as the native menu. The dedicated share pill's own morph
card was explored and dropped: the frame study's verdict held on the pill too,
the native menu's goo is Apple's shader blending the departing pill into the
arriving surface, unreachable by tweening one crisp surface. So the share pill
is a Menu label like the players pill (standing outside the cluster container,
the 26.1 rule), and the system owns its melt. The card's invite-code copy moved
onto the share surface with it: the menu's titled section carries the code, and
its Copy link row carries the URL, so the mid-solve facts card no longer copies
the code (a host mid-solve keeps only the end-game there). Second, the tap-open
exception to the single-surface grammar is ratified for the facts card: on iOS
26+ the tap-opened facts card uses the system's metaball materialize (the same
Menu-melt mechanism, a GlassEffectContainer swapping the pill glass for the open
panel, Mail's timing), because a tap has no scrub and the frame study proved the
goo unreachable by hand. This is scoped tightly: the drag-scrubbed melt keeps
frame interpolation (SP-i1 unchanged, a finger owns progress raw and a two-view
swap snaps under it), and below iOS 26 the facts card falls back to the same
frame-interpolation walk. Only the tap-opened facts card, only on 26+, rides the
system swap. (Superseded by PR #203, 2026-07-12: the metaball materialize is
removed and the facts card becomes a plain system sheet; see the amendment below.)

Amended 2026-07-11 (the toolbar-adoption ruling, judged on device; SP-i6, Route
1). The Rooms→room seam's TOP CHROME becomes the system navigation bar's own
items. SP-i6 variant E proved on the 26.5 sim that the system morphs nav-bar
items IN PLACE across a push (Mail's Edit → Select + "..." grammar), the items
living in the bar's persistent layer while the two screens slide beneath them.
The owner's decisive device fact: with the #132 zoom driving the push ("match
on") the back-swipe SCRUBS the item goo under the finger; without it, it does
not. So the zoom push and the system-toolbar top chrome are ONE package, not two
choices. Production adopts real `ToolbarItem`s for the top chrome on this seam:
the Join capsule becomes a trailing item on Rooms and goos into the room's
trailing cluster (the time pill, then the players and share Menus, split by a
`ToolbarSpacer` so they read as separate pills, Mail's "..." grammar). This
supersedes the hand-drawn top-chrome cluster on this seam: the RoomBar's pieces
retire as hand-positioned overlay glass and re-home as bar items, and the
occlusion clamp reads the system bar's height instead of a reported RoomBar
frame (the standing insets stay constant-built, DESIGN.md §2, so clue length
still can never move the board). The RoomBar cluster law (below) is amended: on
this seam the cluster IS the system bar's item set, keeping our own back button
as a leading item (onBack/kicked-exit semantics preserved, never the system
back), the TimePillRegister and every accessibility label intact. Two findings
carried into production from the SP-i6 sim run. First, a `Label` in a 26 nav-bar
item renders ICON-ONLY (even with `.labelStyle(.titleAndIcon)`), so a bar item
that must read as a word builds its content as an explicit HStack (glyph + Text)
or Text alone; the Join item takes the HStack, matching the retired capsule's
register, flagged for the owner's device eye. Second, the 26.1 Menu-in-container
break gains a bar corollary: a Menu-bearing item lives in the SYSTEM bar's own
container (not ours), and the gate proved the players and share Menus host as
glass labels, fuse into the "..." cluster, and morph in place across the push
without collapsing the bar layout; the menu's own presentation animation on the
tap stays the owner's device call (the same Menu+`.buttonStyle(.glass)`
mechanism RosterMenu already ships and the owner ratified). The full-bleed ruling
(§2) gains a one-line amendment: the board still bleeds to the top edge, but a
TRANSPARENT item-bearing system bar floats over it (never "no bar"), so the
board reads under the bar's glass items exactly as it read under the hand-drawn
cluster. Scope: the Rooms tab and the room only; the Puzzles tab keeps its hidden
bar and hand-set title for now (a follow-up moves it to the same grammar). Below
26 the bar items render as the system's plain material (the one-fallback rule),
and the macOS test host (14) gates the 26-only API exactly as RoomBar/KeyDeck do.
Width finding (device rig-check 2026-07-11): a bar item HARD-SNAPS its width when
its content changes size (a joiner's puck, the reconnect label, the terminal
seal), because the nav bar lays out its item slots in its own UIKit pass and never
joins our SwiftUI transaction, so `withAnimation(.crossyChrome)` around a
width-driving value does not make the bar breathe; the room seeds its true roster
and keeps the first-connect pill terse so the open frame carries no snap, and the
residual snaps are honest, each marking a real change. Arrival finding (device
2026-07-11, refined then settled 2026-07-12): ONE ARRIVAL BEAT. The whole trailing
cluster (share, players, timer) arrives together when the room is live, so
pre-welcome the bar is back-only and the welcome inserts every trailing item on
the same beat, each true at once (solver-filtered members, invite payload, ticking
clock). ClusterPresence keys on the store's sync state (share keeps its own payload
gate on top, never a dead control); a terminal room's sealed cluster arrives the
same way. The earlier cut gated only the timer on the welcome and stood share and
players from REST-mount, so on live data they arrived on different beats, a
staggered ugly sequence (owner device 2026-07-12); gating the whole cluster on one
rule retired it. The insert carries NO animation: the nav bar's slot pass is
UIKit's own and joins no SwiftUI transaction, so the items just appear (device
2026-07-12, same pass as the width snap). A content-only fade-in was weighed and
rejected, because the system draws a bar item's glass capsule from the item's
mere PRESENCE, not its content (rig 2026-07-12: a `ToolbarItem` whose content is
opacity 0 still stands a full glass capsule), so fading the content in would
reveal it inside an already-standing EMPTY capsule, exactly what glass never does.
The bare insert is the honest arrival; Reduce Motion changes nothing, the insert
never animated. Empty-capsule finding and fix (rig + device 2026-07-12): the same
presence-not-content rule broke the yield. When the facts card opens the time
pill hands off (content to opacity 0), but the system capsule stood on regardless,
so an empty glass capsule floated in the bar where the pill was (visible in the
open-card capture, and a contributor to the metaball reading as broken). Fixed by
hiding the handed-off item's shared background (`sharedBackgroundVisibility(.hidden)`
while `timeHandedOff`), which suppresses the capsule while the item stays present
so its frame keeps reporting live (the card's pour-back reads it, no stale value,
no removed slot); the eclipsed back button takes the same treatment. Recorded,
not fixed (device 2026-07-11): the facts-card metaball from the bar-hosted pill is
still broken, the departing stub lives in our GlassEffectContainer and the pill's
glass in the system bar's, and two containers cannot blend, so the goo departs
orphaned; the facts-card presentation awaits an owner redesign and the morph code
is untouched (the empty-capsule fix above removes the hollow capsule that made the
break read worse, but the two-container blend remains the owner's redesign).

Amended 2026-07-12 (the live-data birth rule; owner device finding on the real
backend). On live data the top chrome POPPED: share and players did not animate
with the #132 zoom push (they did on the fixture), and the timer arrived
unceremoniously. The diagnosis, confirmed: RealRoomView WITHHOLDS SolveScreen
until the REST view lands (the I3f rule, the RoomOpening quiet canvas), and
RoomOpening carried NO toolbar items, so during the push there was nothing to goo
into on live data; every item popped at REST-mount. DemoRoom mounts SolveScreen
instantly, which is why the fixture looked right. The rule: THE BAR IS BORN WITH
THE PUSH. The withholding room carries its chrome even before the board
(RoomOpeningToolbarHost over the RoomOpening and RoomOpenFailure branches), so
OUR back button stands from the push's first frame (a way out on the failure
branch too). The whole trailing cluster (timer, share, players) arrives together
on the welcome's beat once SolveScreen mounts (one arrival beat, above); nothing
trailing stands pre-welcome.

The placeholder seed experiment, RETIRED 2026-07-12 (owner device finding). The
first cut threaded a RoomArrivalSeed beside the path (the tapped card's member
count and name) and stood that many PLACEHOLDER pucks pre-REST, so the players
pill would show at true width from frame one. It was WRONG BY CONSTRUCTION: the
pill cluster is solvers-only (owner ruling 2026-07-10, guests seat as spectators
and leave the top bar), but a card's `memberCount` counts EVERYONE including
spectators and guests, so the placeholder count never matched the solver-filtered
pill that lands. And the achromatic hollow placeholder pucks read as an ugly empty
pill on device. So the whole seed vocabulary died: RoomArrivalSeed, the
count-driven placeholder roster, the RosterMember placeholder flag, and the
hollow-puck branch. The REST-roster seed (GameStore.seedRoster from `GET
/games/{id}`) SURVIVES: it is identity-true (the real member ids, gated to
`connecting`, overwritten by the welcome's live roster), so the pill lands at its
right width when the board mounts, no count guessed from a list row.

The timer's self-owned glass carve-out, REVERTED 2026-07-12 (owner device finding:
the wrap). A brief experiment gave the time pill its OWN glass inside the bar item
(its own horizontal padding 12, pillHeight frame, ChromeGlassSurface, a scale
settle) and permanently suppressed the item's system capsule, so its arrival could
ride the chrome spring as a materialize. Inside a WIDTH-CONSTRAINED bar item that
own-padding wrapped the clock to two lines where the system capsule never did (the
longest content, the reconnect "Back in Ns" label plus clock, was the tell). So the
pill goes back to the bare SYSTEM CAPSULE: the plain button carries the content and
the nav bar draws the glass and sizes the capsule on its own pass, no wrap. Its
arrival is the bare insert on the welcome beat, one beat alongside share and players
(above). The handoff suppression is the real fix and STAYS: when the facts card
opens (or an eclipse) the pill's content goes to opacity 0 and its shared background
hides in lockstep (`sharedBackgroundVisibility(.hidden)` while handed off,
BarItemGlass.backgroundHidden), so no hollow capsule floats where the pill stood.
Every glass bar item (the pill, the back button, the Menus) now rides that ONE rule:
system glass, visible at rest, suppressed only on the yield.

Amended 2026-07-12 (the seeded-birth rule; the goo on live data). The #132 zoom push
goos the Rooms Join item into the room's trailing cluster, but the goo needs the
cluster to EXIST during the push. The one-beat rule above (whole cluster on the
welcome) left the withholding bar back-only, so on live data nothing goos: the pills
pop at the welcome, after the push. The fix is TRUE DATA, not the retired placeholder:
the list row now carries every member's full identity (`{userId, name, avatarUrl,
role}`) and the member-only invite code (the §12 row expand, wired ahead of this seam),
so a CARD-TAP arrival is born with players + share STANDING, identity-true from the
row's member stack. The tap records the card's members and code as it opens the room
(keyed by gameId, cleared on sign-out); RealRoom seeds the
store's roster from them at construction (each member not-yet-heard-from at `connected:
false`, name/avatarUrl/role TRUE from the wire; GameStore.seedRoster stays gated to
`connecting`, the welcome stays the authority) and takes the seeded invite code so the
share payload exists pre-REST (REST overwrites both when it lands). The withholding bar
(RoomOpeningToolbarHost) and the full bar (RoomToolbar) both stand the seeded players
and share pills in the SAME placements, so the nav bar keeps their identity across the
withheld→ready swap and nothing re-inserts; the goo therefore plays on live data with
ZERO placeholders. The players pill renders the seeded members through the exact same
RosterMenu → RosterList.cluster path the live pill uses, so the solvers-only display
rule applies identically: a seeded spectator seeds the store but never widens the pill.
The one-beat rule remains the UNSEEDED fallback (deep links, code-joins, which have no
card and record no seed): their whole trailing cluster still arrives together on the
welcome. And the TIMER stays a welcome arrival on BOTH paths: its clock genuinely needs
the welcome, so ClusterPresence gates the timer on the sync state alone (`showsTimer`)
while the players and share pills gate on `seeded || live` (`showsPlayers`/`showsShare`),
one pure seam, no view-inline branch (ClusterPresenceTests / SeededRosterFilterTests pin
it). This SUPERSEDES the placeholder seed experiment above, which died because its data
was false (count-only, guests miscounted, hollow pucks); this is true data, roles
included, which is the difference. The board still does not move at any beat (the §2
constant inset is untouched; -pillArrivalLab holds at 0.00 pt drift through the seeded
sequence). The seeded withholding frame is offline-judgeable through -seededBirthLab
(evidence only).

Amended 2026-07-12, same day (the one-host arrival; the mid-transition paint
finding). On device against the live stack the seeded bar stood HOLLOW: capsules
without glyphs until the welcome's rebuild finally painted them (the owner's "empty
pills", second sighting; the overnight burst's f_18/f_20 pin it). The mechanism: bar
item content hosted or re-hosted while the zoom push is in flight is measured but
never composited, and a whole-host swap even after the push blanks every item for a
beat. So the withheld→ready TOOLBAR SWAP above is retired: the live room mounts ONE
SolveScreen with the push, and that screen owns the bar for the room's whole life.
Pre-REST the screen withholds the board and the deck (`opening`; the stand-in
geometry never paints), and the bar's ITEM SET is frozen at its birth shape until
the push settles (`barSettled`: presence computes against `connecting` until then),
so the timer only ever inserts into a settled, standing bar. The SelectionModel is
built once over the stand-in and re-targeted in place when the REST geometry lands
(SelectionModel.retarget; the view's @State pin holds one instance).
RoomOpeningToolbarHost survives only on the room-cannot-open screen. Two
corollaries, both owner-ratified on device the same day. First, the room's CONTENT
is our own hierarchy and paints fine mid-flight, so the board, clue bar, and deck
arrive at `ready` (inside the zoom on a fast wire, the old immediacy) riding the
chrome spring: the grid fades IN PLACE (its constant top edge untouched, §2), the
deck rises from the bottom edge (the system keyboard's grammar; removals keep the
quiet crossfade), the clue bar fades on its own presence one frame behind. (Amended
17.1b: in practice only the board and the letters animated; the reaction key and the
dynamic clue bar sat outside the beat's animation and popped, and the letters rose from a full
screen height below. The whole stack rides the beat now, the deck and reaction key rise
as one instrument from just below the screen, and the dynamic clue bar fades in place with
the board; §7.) Second,
the way home: the zoom's interactive pop was real but starved, because the grid
camera's one-point drag claimed every touch on the board (hiding the system back
button does NOT disable the pop machinery; the device census pinned it enabled and
delegated). The leading 24 pt of the grid is now the edge-pop gutter
(CrossyGridView): a strip that takes taps (same cell resolution) but stands no drag,
so an edge swipe belongs to the system's own dismissal again. The back button's hit
surface also grew to the capsule it always drew (a bare chevron is a ~10 pt target;
the label now fills 28 pt, all of it tappable, the circle unchanged).

Amended 2026-07-12 (the facts surface goes plain; PR #203). Every pill-inflate
morph for the facts card retires. The tap-opened facts card is now a plain system
sheet (RoomFactsSheet, one fixed detent, the ShareQRSheet register), not a morph:
the PillInflation prototype and its metaball / clean / overshoot inflation are
removed, the owner having read the morph as ad-hoc goo, and a system sheet is the
same verdict the roster and share surfaces already earned (RosterMenu, ShareMenu).
This SUPERSEDES the 2026-07-11 rulings that ratified the pill-inflate morph and the
26+ metaball materialize for this surface (both marked superseded in place above),
and it dissolves the recorded-not-fixed bar-hosted metaball break (two containers
cannot blend): there is no morph left to break. Scope: the facts card is a
mid-solve surface only, gated to an ongoing room (SolveScreen gates openFacts to
ongoing), so a tap on a terminal pill is a no-op; at completion the pill seals and
stands as the record (the frozen clock beside a quiet check). Post-game stats move
to the analysis surface, never the sheet (the endgame replaced that surface on iOS,
root ROADMAP 18.5.6). The clue-browser melt keeps its
drag-scrubbed frame interpolation (SP-i1 unchanged); only the facts card changed.

Content rides the morph (owner device finding, 2026-07-10; scoped 2026-07-11).
A drag-scrubbed morph is never empty glass: the clue bar's pinned row travels
with the surface and hands off from the chrome it left, so the melt never
inflates hollow under a finger and nobody renders twice. Content new at the
open end (lists, names) fades in late. The facts card, tap-opened and fast on
the chrome spring, takes the fade-in-late rule for ALL its content since the
timer-pill redesign: its clock-rider read as theater, so the surface grows
clean instead. The morph targets:

- Pull the clue bar up: it melts into the clue browser. Release below threshold and
  it pours back. With the browser open, a downward drag scrubs the melt back under
  the finger (SP-i1 unchanged: the finger owns progress raw; release settles by
  position and velocity, the sheet grammar). The drag resolves against the
  scrolling clue list the way system sheets resolve it: it takes the surface only
  while the list rests at its top, otherwise the list scrolls, and a pull that
  runs the list into its top hands the surface over mid-gesture (PanelDismiss
  pins the arbitration). The pinned row keeps its own bidirectional drag.
  (Amended 17.4, `design/solve/UX.md` "The clue list": mid-solve the melt runs the
  other way. The slot holds its top edge as the pinned header and the surface unrolls
  DOWN over the deck to the safe-area bottom, never over the board. The same melt,
  retargeted: a pull down on the slot opens, up closes, 1:1 against the bottom edge's
  travel (`GlassMorph.opensDownward`), and the flick reads in the opening direction.
  The list's own dismissal is mirrored: an upward drag takes the surface once the list
  rests at its end. The list opens scrolled to your clue, no scroll animation, and the
  header grows downward to show the clue in full. The deck under the surface is masked
  away above its moving edge, covered rather than pushed, so glass still never stacks,
  and takes no touches while the list is open. Reduce Motion cuts. The completed room's
  sheet keeps the upward rule above.)
  (Superseded 2026-12-05, Home Row, `design/solve/UX.md`: the slot is constant and
  the type steps instead; the rest of this paragraph is history.)
  The bar itself breathes with the clue (owner ruling 2026-07-10, the ClueFitLab
  verdict): a long clue wraps to at most three lines and the bar's slot sizes to
  the same words (ClueBarSizer, the row's invisible twin). Since the full-bleed
  ruling the slot floats over the board, bottom edge pinned above the deck, so the
  bar grows upward over live cells on the chrome spring and NOTHING else re-lays
  out; the board never moves with clue length (the camera rescues an occluded
  selected cell, section 2). The capsule keeps radius = height/2 as it grows. One
  line floors at the standing 52, so short clues are untouched. Past three lines
  the ellipsis returns (the pathological clue on the narrowest phone). Reduce
  Motion cuts the height change.
- Tap the players pill: the board steps back to everyone round it. Hold it, or tap it where
  there is no board to step back from: the roster menu flows out of it, the system's morph
  (rows carry rendered pucks, names, and the quiet state word; the spectator's
  Join in is a real menu action, and a host's row for anyone else nests a
  destructive Remove from room with one confirm).
- Tap the time pill: the room's facts arrive (owner ruling 2026-07-10: the time
  pill is the room's facts), by one mechanism in every moment (the 2026-07-11
  redesign): the pill inflates into the facts card. On iOS 26+ the inflation is
  the system's metaball materialize (ruled 2026-07-11); below 26 it is the
  chrome spring's frame-interpolation walk. Mid-solve the card carries the
  room's name and the crossword's facts with the live clock as the headline,
  then a hairline and, for the host, the end-game (copying the invite code moved
  to the share menu, 2026-07-11). At completion the same tap summons the same
  surface as the stats card (ID-2: the timer becomes the headline, frozen),
  operations gone. Content fades in late as one block (the browser-list rule);
  an outside touch pours the card back and the pill, sealed or ticking, summons
  it again. (Superseded by PR #203, 2026-07-12: the facts card is a plain system
  sheet, mid-solve only, gated to an ongoing room; a terminal pill tap is a no-op
  and post-game stats live on the analysis surface. See the §4 amendment.)
- Tap the share pill: the share menu flows out of it, the system's morph (the
  RosterMenu mechanism, ruled 2026-07-11). Copy link, Share…, and Show QR code
  (a small system sheet, since a menu cannot render a scannable code inline);
  the titled section carries the invite code, the read-aloud channel.
- A rebus entry rises from its square as the lens and settles back into it when written
  (`design/solve/REBUS.md`).
- Backgrounding the app condenses the room bar into the island.
- On the home screen, New game and Join ride as a cluster and merge to one pill on
  scroll.
- On a panning 25x25, standing bars thin while you travel and return at rest.

**Transient panels yield to intent** (owner ruling 2026-07-10). A touch outside
an open custom panel (the facts card, the clue browser) dismisses it and still
lands where it fell: no dead tap-catchers, the room never eats a touch. Panels
are mutually exclusive, opening any one pours back the others, and a status
transition to completed or abandoned pours back the melt and an open mid-solve
facts card (its operations just died with the room; completion re-summons the
card as the stats card from fresh geometry). The one exception is a live
finger: a melt being scrubbed is never force-closed, because the finger owns
progress (SP-i1). The one system transient, the roster menu, keeps the
system's own manners: the outside touch that dismisses it is swallowed,
exactly as Mail's is.

**Presence glints.** Chrome stays achromatic until a person passes beneath it: a
cursor sliding under the clue bar throws a brief specular in that player's color
across its edge. Glass borrows color from the room; this is the only color glass
ever carries, with one scripted exception at completion (section 8).

**What glass never does:**

- Tint with brand color.
- Touch the word being solved. The rebus lens stands beside its square, over a strip of
  neighbours at most, never over the word in hand.
- Stack on itself. One glass layer, ever; a sheet replaces a bar. Sheets here are
  custom overlay panels: a system sheet presentation hard-cuts and stacks glass on
  glass (SP-i1), so it never appears in the room.
- Survive Reduce Transparency as-is. Every glass surface has a considered solid
  fallback.

**Below iOS 26.** The floor is iOS 18 (owner ruling 2026-07-10, amending root
DESIGN.md D06). Glass APIs need 26, so on 18 through 25 every glass surface
renders as one simple blur material: same geometry, same layout, same motion,
the system's regular material in place of glass. One fallback for all chrome,
never a second design system, and no per-piece fallback decisions. Degraded is
accepted.

**Arrival notes: the join sheet** (owner device report 2026-07-10). Join with a
code was a full push, and it jolted: the screen focused its field in onAppear, so
the keyboard animated up while the push was still mid-flight, the slideover racing
the keyboard. The owner ruled for a glass sheet that flows out of the button. Two
honest mechanisms on 26 were weighed by motion quality:

- **The zoom push** (`.navigationTransition(.zoom(sourceID:in:))` with
  `.matchedTransitionSource` on the button) keeps every navigation semantic
  untouched, but it stays a full-screen push: the whole page zooms in, the interior
  is still a plain canvas, and it never reads as a sheet growing out of the control.
  It solves the source but not the surface. Rejected on feel.
- **The glass sheet** (a system sheet presentation, one small detent for the field
  plus the button) is the surface the owner asked for. On 26 the sheet wears the
  material treatment; paired with the button as its zoom source, it grows out of the
  capsule instead of sliding over the page. This is the Mail mechanism the roster
  already rides (a system presentation flowing out of the glass control that
  presents it, §4 amendment): the arrival sheet is that grammar reused. SP-i5
  rejected system detent sheets for in-room panels because a detent sheet cannot
  melt into the clue browser; arrival has no melt law, so that finding does not bind
  here, and the owner explicitly asked for a sheet. Adopted.

The keyboard rises WITH the presentation, not after it (amended the same evening:
deferring focus one presentation-length let the sheet settle at its detent and
then jump, the system's keyboard avoidance shoving the whole container up with the
content following, owner device report). In a sheet the keyboard is part of the
rise: the field focuses as the sheet appears and the system lifts sheet and
keyboard as one motion from the bottom. The focus task still cancels with the
sheet, so a fast dismiss never fights a pending focus. Below iOS 26 (and the macOS test host, floor 14) the sheet slides in as a
plain material sheet and the zoom is skipped: no glass required, the §4 one-fallback
rule. Semantics are unchanged from the push: success dismisses the sheet and sets
the path to the room alone, so back from the room and the kicked exit both land on
Rooms, never a stale code field.

**Arrival notes: the tab bar** (owner ruling 2026-07-10 late; amended 2026-12-16).
The signed-in shell is the system tab bar carrying two places, Rooms and Puzzles.
Settings is no longer a tab (owner ruling 2026-12-16): the person's puck, their
color and avatar, stands at the top of Rooms, trailing the 32 pt title as the
account button does in the App Store and Music, and opens Settings as a sheet with
Done. The puck is a person, so it wears their color; the chrome around it stays
achromatic. Its spoken label is Settings. `-i3Tab settings` raises the sheet at
launch, and a deep link closes it before it pushes a room. The bar is adopted,
never imitated: on 26
it is the system's Liquid Glass; on 18 through 25 it is the plain material tab
bar, the same one-fallback rule as all chrome. The selected tab wears ink, not
the system blue (chrome stays achromatic; people and the destructive tone are the
only color). Each tab has a stack of its own: a room pushes inside the tab it was
opened in and hides the bar, because the board and deck own the whole screen (the
full-bleed ruling), and the bar returns on pop. `Whereabouts`
(`Sources/CrossyUI/Shell/`) alone says where a press, a link, a notification or an
answer leads, and its tests are the list of them. (From 2026-07-10 to 2026-12-16 Settings was a tab and the
account puck was retired; the puck is back, beside the title rather than in the
bar's corner, which Join holds.) New game is not a tab: an action is not a
place, and it rides the create-flow slice, inheriting the standing bottom slot
Join vacated (the cluster-merge moment is amended: Join stands top-trailing
now, ruled the same night). Puzzles is browse-only until then: paper cards, no
tap targets, no promise the flow can't keep. Welcome stays bar-less; there is
no shell before there is a person.

**Arrival notes: the join panel** (owner ruling 2026-07-10 late, "code or QR").
Join is a small glass capsule top-trailing on Rooms — the corner the account
puck vacated — and its sheet is camera-first: a dark viewport (a camera is a
window, not paper) scanning for any invite QR, the typed path always standing
beneath it. A scan is the same act as typing: the digested code (InviteScan:
the share link, the /g/ unfurl link, or a bare code) fills the field and
submits, so the person sees what the camera read, and DENIED's finality binds
scans exactly as keys. One attempt per scanned code; a QR lingering in frame
never becomes a retry loop. The keyboard law bends here, deliberately: this
sheet does NOT autofocus (the keyboard would bury the viewport); the field
focuses on tap. The camera then stays LIVE under the keyboard (owner ruling
2026-07-11, superseding the earlier "viewport folds on focus"): a person can
type a code and keep scanning at once, so the viewport does not fold to
nothing, it shrinks to a compact live strip (~130 pt) riding above the keyboard
while the resting window is ~300 pt, and the sheet raises its detent from the
resting camera-first fraction to a taller focused fraction so the strip and the
field both clear the keys. The change rides the chrome spring, both heights at
once, and the camera session never tears down (the strip only resizes, so a
scan still fills and submits mid-type). The screen owns the detent, because it
owns the field's focus; the sheet keeps swipe-down dismissal and its drag
indicator. Camera refused or absent (the simulator has none): one plain
sentence in the viewport, which shrinks the same way on focus so the focused
layout never collapses in the denied state either; the field is untouched —
never a dead end. The camera itself is the app target's (AVFoundation behind a
scanner slot and a verdict enum, AD-2); CrossyUI renders chrome and digests
payloads, and the digest is pure and pinned (InviteScanTests).

**Arrival notes: the camera sheet** (2026-12-15, a proposal built for the owner to rule on;
it amends the join panel above and Show on a TV's first sheet, which shared its grammar).
One sheet for every code read off another screen (`CodeSheet`): Join a room and Show on a TV
differ only in their words and the code's shape. Three things and nothing else: the window,
the squares, one line.

- **The window** (`CodeWindow`) is the dark pane, with one mark in its middle: a square of
  the board drawn as four corners, saying where to hold the code. When a code is read or
  written the corners close into a whole square, which fills with ink (one of the board's
  black squares) while the picture dims; an accepted code draws a check on it. A refusal
  opens the corners again.
- **The squares** (`CodeSquares`) are the code as a crossword entry, in the board's own
  squares and lattice (`BoardTokens`), as wide as the window: two threes for a TV, two
  fours for an invite. They replace the dotted field. The square the next key lands in
  wears the person's cursor, coat and rim, the one colour on the sheet (people are the
  only colour, §3). A real text field lies over them with its text unseen, so the system
  keyboard, paste and VoiceOver meet a field.
- **No button.** The camera fills the squares or a hand does, and the last square sends
  (`CodeSheetModel`). A refused code stands in the quiet tone with its sentence in the
  line: the next key starts over, delete edits it, return sends it again. A final refusal
  (`DENIED`) is never asked again.
- **One line** under the squares does all the talking: "or type the code" at rest, the
  progress word, the refusal, the result. It keeps its height, so nothing above it moves.
- **Dismiss on success.** An accepted code is shown for a beat (0.9 s for a TV, 0.45 s for
  a join, whose confirmation is the room itself) and the sheet closes itself. For a TV the
  room then says "The TV will show the room in a moment." in its clue bar
  (`RoomNotice.tvConnected`), so the result outlives the sheet; nothing ever blocks. The
  room's TVs and Disconnect are the share menu's alone (`ScreensMenu`), so the sheet holds
  the one act.
- **The camera stays live under the keyboard**, as ruled 2026-07-11: the window is
  flexible between a 120 pt floor and its resting height, and the sheet rises from its
  resting detent to its typing detent with the squares' focus. The capture session never
  tears down.
- **No camera** (refused, absent, or a code that arrived already refused from a tapped
  link): no window at all, where the old sheet kept a dark box holding a sentence. The
  sheet is a card as tall as what it holds, the keyboard part of its rise; the line says
  the camera is off, and Open Settings (a quiet capsule) opens this app's page in Settings.
- Haptics: a medium impact when the camera reads a code, the error notification at a
  refusal (with one short shake of the squares, none under Reduce Motion), success at an
  accepted code. Reduce Motion also stills the mark's breath and the light that passes
  along the squares while a code is on its way.

**The deck is the keyboard, to the system** (owner ask 2026-12-13: "setting the
keyboard area to be an actual keyboard, but maintaining the animations"). iOS rests a
Picture in Picture or FaceTime window above whatever it believes is the keyboard, and
it believed the deck was content, so the window sat on the keys. The system does not
care what a keyboard looks like, only where it is: Picture in Picture, the keyboard
notifications and the keyboard layout guide all read the keyboard's published frame.
So the room publishes the frame and keeps the pixels. While the deck stands, the
room's one first responder (`HardwareKeyboardHost`, the same responder that reads a
hardware keyboard) vends an `inputView` that is empty, clear and deaf to touches,
self-sized to `SolveLayout.keyboardClaim`. The deck draws where it always drew, in the
room, and takes its own touches through that frame. The room ignores the keyboard safe
area, since it is already laid out around its own deck, so the layout is the same
function of the same numbers with the claim up or down.

Where the frame's top sits comes from two things kept apart: a design and a
measurement.

The design is where the floating window rests, and the owner ruled it over two device
passes on 2026-12-14. The first build published everything under the board, slot
included, and the window rested a band above the slot that read as arbitrary; the
ruling was "the pip should sit over the clues". The second build put its bottom edge
on the Q row's top, and the ruling was "the video is too close to the keyboard". So the rule: the window's bottom edge rests on the clue
slot's bottom edge. It covers exactly the clue, and the deck keeps the air it always
had above it, the class's gap between slot and keys. That is
`SolveLayout.pictureInPictureRestLine`, read off the layout with no number of its own,
so it holds on every device class and at every text size by construction. (A larger
text size grows the slot upward from its bottom edge, which rides the deck. Text size
can still lower the whole deck by the full-width snap, at most 8 pt, and the line goes
with it, so it never moves against the keys.)

The measurement is the system's. iOS rests the window's bottom edge a margin above the
keyboard's published top. Apple documents no such number. On the owner's phone
(440x956, iOS 27) it measured 68 pt in two screenshots, and building with 68 put the
window exactly where the arithmetic said. It lives in `SystemPictureInPicture`, a
table by device class with one measured entry; the other classes borrow it and say
so.

The published top is the one plus the other and nothing else:
`keyboardClaim.top = pictureInPictureRestLine + SystemPictureInPicture.restMargin`,
which lands inside the letter rows. The frame is not the deck's outline. It is what the
system has to be told for the window to land on the rest line, and since nothing in it
is drawn or touched, its shape is free.

Recalibrating. Debug builds can draw the rest line: open
`crossy://debug?pipRestLine=1` on the phone (`=0` clears it; the launch argument
`-debug.pipRestLine YES` does the same for a run). A hairline appears on the clue
slot's bottom edge with a tick at each screen edge, and a caption under the verb row
states the numbers the build is using. Park a floating video low. Sitting right, the
line shows as a thread directly under the window's bottom edge. If a band of room
shows between them, the system's margin on that phone is larger than the build's by
the band; if the window covers the line, smaller. Measure the band in a screenshot
(pixels, over the screenshot's pixels per point), change that device class's one entry
in `SystemPictureInPicture.measuredRestMargin`, and record the reading in its comment
and in `KeyboardClaimFrameTests`. Nothing else is tuned by hand.

The deck's pixels stay in the room on purpose. An input view lives in the keyboard's
own window, above the app's, outside the navigation transition and outside the room's
SwiftUI hierarchy. A deck drawn there cannot zoom back into its card with the room
under a finger, cannot be covered by the clue list, cannot turn into a vote's two keys, cannot crossfade
in place for the endgame, and slides away under every system sheet. Each of those can
only be patched by keeping a second deck in the room for the moments the keyboard's
window cannot serve, so the room's deck is the only deck and the keyboard's window
holds nothing. (PR #223 hosted the old deck in the input view; it got the floating
window right and lost the pop.)

When the claim stands is pure and pinned (`DeckClaim`, `DeckClaimTests`): a settled,
ongoing room with a seat. A vote's two keys keep it (they stand in the deck's own frame,
and a floating window must not jump); a system sheet, a spectator's seat and a
terminal room release it; so does the first frame of a pop, the edge swipe included,
and a cancelled swipe claims it again. The claim arrives after the push has landed,
never during it, so the list underneath never lays out against a keyboard. VoiceOver
running releases it too: VoiceOver finds what is under a finger by asking each window
in turn, the keyboard's first, so under VoiceOver the room is the room it was before
the claim.

The keyboard's window does not leave an input view alone, and the claim answers it in
two ways (`DeckClaimInputView.standsClear`). The window lays a backdrop behind every
input view, a pane of glass on iOS 26 and later that the system can bring forward well
after the keyboard is up; the claim hides whatever shares its superview. The backdrop
and the host view around it also take the touches an empty input view declines; the
claim turns user interaction off on whichever of its ancestors answers the window's
own hit-test over it. Every view it touches is handed back as it was when the claim
leaves, and none is found by a private name: the siblings are whatever is beside the
claim, the ancestors whatever the hit-test returns.

The fail-safe (`DeckClaimGuard`, pinned in `DeckClaimTests`). The host reads the same
hit-test at seven points over the claim on every signal and a slow heartbeat. If the
window still takes a touch, or answers with a view this code does not understand, twice
running, the frame is refused for the life of the room and the input view leaves. The
room is then exactly the room before the claim: no input view, the deck taking its own
touches, a floating window free to sit on it. Typing is never what gives.

## 5. Two grounds, one app

One identity with a light ground and a dark ground, not two directions. Studio is
the chassis, Panton is the blood, Observatory is the night.

**Studio (light).** Bone paper, ink glyphs, chrome that barely exists.

| token     | value   |
| --------- | ------- |
| canvas    | #F2F1EC |
| cell      | #FFFFFF |
| ink       | #1D1B18 |
| block     | #1B1A17 |
| grid line | #D9D6CD |
| number    | #8B877D |
| check     | #F5DAD6 |

**Observatory (dark).** The grid as an illuminated instrument panel: blocks recessed
darker than the canvas, letters as bone light, teammates as indicator lamps. Cursors
and pucks carry a faint bloom; motion stays small and glow does the amplification.
Since 2026-12-15 it wears Moonlight (owner: "ship moonlight"): one cool blue-black
family, the gold lamp the only warm thing. The grid line and number keep their old
steps in the cool hue (1.17:1 on the card, 4.1:1 on the canvas).

| token     | value   |
| --------- | ------- |
| canvas    | #0E1017 |
| cell      | #14171E |
| ink       | #E8EBF1 |
| grid line | #21252D |
| number    | #70757E |

**The board's own tones** (owner direction 2026-12-05, "cursor by shape, dark board
contrast"). The solving board paints from `BoardTokens` (Grounds.swift), apart from
the surface tokens above, which still dress cards, settings groups and sheets. Studio's
board is its surface set, unchanged (cell, block, grid line, number, check as in the
Studio table). Observatory's board was at 1.2:1 cell to block and 1.15:1 lattice, so the
block pattern vanished in the evening call the ground exists for. The open squares now
lift off the canvas and the blocks sink to near-black, inside the narrow window where
both floors hold: at least 1.6:1 cell to block and bone ink above 10:1 on a square.
Moonlight (2026-12-15) moved the board into the cool family: slate squares, a cool
lattice, and numbers lifted to 5.0:1.

| board tone | Studio  | Observatory | Observatory, measured            |
| ---------- | ------- | ----------- | -------------------------------- |
| cell       | #FFFFFF | #303640     | ink 10.2:1; canvas 1.56:1        |
| block      | #1B1A17 | #040408     | cell to block 1.68:1             |
| grid line  | #D9D6CD | #474D59     | 1.43:1 on the cell (Studio 1.4)  |
| number     | #8B877D | #9FA6B3     | 5.0:1 on the cell                |
| check      | #F5DAD6 | #67333A     | 1.22:1 off the cell; ink 8.3:1   |

Two alternates passed the same floors and lost on look, kept for an overrule. Well:
cell #31303B, true-black block #000000, firmer line #4F4E5A, number #8C8994 (1.62:1,
ink 10.8:1, line 1.6:1); the line reads a touch busy. Steel: cell #31343E, block
#030407, line #4A4E59, number #8B8E98 (1.65:1, ink 10.3:1); a cooler cast that leaves
Observatory's violet-black family. Moonlight later took the cool family on purpose
(Observatory, Night paper and Moon tile lost to it). BoardContrastTests holds every
floor.

**The switch** (owner, 2026-12-06: "why are the switches white in the settings?"). A
switch is ink, never system green: color is for people. A system Toggle tinted ink keeps
its white knob, which vanished on Observatory's bone track (1.2:1), and its off track sat
at 1.3:1 on Studio's white card; neither is reachable through the public API. So every
switch in the app wears the ink switch (`.toggleStyle(.ink)`, InkSwitch.swift), the
Android twin's grammar: on is an ink track with a knob in the card's own surface, off a
faint track of ink over the card with a muted knob of deeper ink (SwitchTokens). The
geometry, spring, touch target and accessibility element stay the system switch's (the
accessibility element is a real system switch), Increase Contrast firms the off state,
and On/Off Labels draws the system's I and O. SwitchContrastTests holds the floors: knob
to track 3:1 in both states, track to card 1.5:1 off and 3:1 on.

| state, measured on the card | Studio                      | Observatory                 |
| --------------------------- | --------------------------- | --------------------------- |
| on: track, knob             | #1D1B18, #FFFFFF; 17.2:1    | #E8EBF1, #14171E; 15.0:1    |
| off: track (to card), knob  | #CDCDCC (1.59:1), #615F5D   | #3A3D44 (1.65:1), #93969D   |
| off knob to track           | 4.0:1                       | 3.7:1                       |
| off, Increase Contrast      | #BBBBBA (1.92:1), 5.1:1     | #4B4E55 (2.15:1), 4.6:1     |

**Panton contributions**, alive on both grounds: the saturated roster, the courage
of the celebration, the sculpted key deck, capsule geometry on chrome. Panton's
continuous molded forms are also the argument for the morph grammar in section 4.

**Room silhouettes.** The Rooms cards paint the puzzle's black-square pattern in their
own tones, not the board's (Grounds.swift `SilhouetteTokens`), so a face can read on a
card without the solving board moving. Studio keeps the board's look. Observatory lights
the open squares: on a dark card the surface cell and the old board block sat at 1.2:1
and the pattern vanished, so the open squares take moonlight, a cool grey-blue tile, a small
lit window rather than a slab. The warm bone they first wore read sickly in the dark; the
moonlit key sits with the violet-black void and the night surfaces. A done room dims to
stay quieter yet legible (about 3:1 on both grounds). SilhouetteContrastTests holds the
floors: 3:1 open to block (8.0:1), 3:1 open to card on the dark ground (7.2:1), 2:1 once
dimmed (2.9:1). Web and Android paint the same Observatory values.

| tone            | Studio  | Observatory |
| --------------- | ------- | ----------- |
| open            | #FFFFFF | #9DA5B3     |
| block           | #1B1A17 | #0A0910     |
| line            | #D9D6CD | #878E9A     |
| terminal dim    | 0.45    | 0.5         |

**Lists before they land** (ROADMAP 20.2; the rules are `docs/design/loading.md`). Rooms
and Puzzles stand on their first frame as blank paper: the real cards at true geometry,
drawn by the loaded card's own body, with bone blocks where the ink will go and one slow
sheen crossing the whole screen on one clock. Studio presses its bone canvas a breath
darker into the white card (#EEEDE8, 1.17:1); Observatory lifts its bone ink to a low lamp
over the dark card (#23262D, 1.18:1), never a dark well, which would read as a black square.
A face is a square block at the silhouette's footprint; the dots are blocks at the dots'
size, since no one is known yet. The count is the last visit's, capped at one screen
(ListShapes.swift); the timing is the twin constants (`Motion.Loading`); Reduce Motion
stills the sheen. `-holdLoading <ms>` holds the first pages for review.
BlankPaperToneTests holds the floors.

**Ground selection (ID-3, amended 2026-12-19).** The app follows system appearance by
default; Settings, Colours offers Light, Dark or System on this device (owner, 2026-12-19),
applied app-wide in place through the root's colour scheme. The Live Activity, the widgets and
the app icon keep following the system. Marketing and App Store screenshots lead with
Observatory, because the honest use case is an evening call.

**Themes.** Each look is one `Theme` entry in `Sources/CrossyDesign/Themes.swift`: its
paper for the grounds it offers, Studio's being the tables above. A person picks a day theme
and a night theme apart, stored on the device; the ground on screen picks which paints
(`\.gridGround`, ThemeEnvironment.swift). A night-only theme (OLED) is listed and resolved
only by night. Hidden themes are listed once this device has unlocked them (five taps on
Crosstopher at the foot of the Colours page, ThemeUnlock.swift); a long press on one offers to
hide the pair again. `ThemeVectorTests` pins every entry to `vectors/themes` and runs its
floors.

## 6. Type

SF Pro everywhere; New York appears nowhere. Grid glyphs are SF Pro at weight 600 on
the light ground and 500 on the dark (dark grounds fatten type), sized to the cell
module, never below legibility at the 25x25 zoom floor. Clue text is SF Pro at
regular weight, sized for arm's length. Timers, invite codes, seq-like values: SF
Mono or SF Pro with tabular numerals; the shared clock never jitters in width.
Uppercase labels (clue numbers, chips) take a touch of tracking. No display face; the
crossword is the display face.

## 7. Motion and haptics

Grammar: standing chrome uses small springs with no overshoot. Overshoot is reserved
for people and celebration (a puck arriving, the mosaic). Every animation has a
reduced-motion equivalent that crossfades instead of moving.

- **The flash** (PROTOCOL.md section 8): roughly 300 ms in the winner's color when a
  visible value changes under you. The loudest thing in the room; it gets a tuned
  curve (sharp attack, long decay), not a linear fade.
- **Haptics**: a light tick when the cursor travels to another word — a block
  crossed, a line changed, a swipe between words, the axis toggled (owner ruling
  2026-07-10, broadening the block-cross tick; steps within a word stay silent); a
  soft thud when a word completes; a double tick when a word you were mid-typing is
  finished by someone else; a distinct completion pattern for `gameCompleted`.
  Never a haptic for a teammate's routine letters (that would buzz constantly in a
  lively room).
- **The key deck**: specular pop plus haptic tick per press, sixty times a minute,
  tuned on hardware before anything else is (ID-4). Held past 350 ms, Backspace alone
  repeats at about 12 a second with a soft tick per step, lighter than the press's
  (UIKit's soft impact at 0.5), stopping at the start of the word (17.6,
  `design/solve/UX.md`).
- **The deck arrives as one instrument** (17.1b, `design/solve/UX.md`): letter rows,
  verb row and reaction key in one container, rising from just below the screen's
  bottom edge on the chrome spring (0.30, damping 1) while the board and dynamic clue bar fade
  in place; the instrument changes in place after that (terminal status, seat change:
  a crossfade, the reaction key standing). Reduce Motion: a cross-fade in place.
- **The fan re-divides the verb row** (17.1b): one glass row, five pieces walking
  between the verb keys' frames and the fan's slots on the chrome spring, the bar
  dividing into the middle three in the container's own goo. Glyphs replace inside
  the glass: out on the key-press spring (0.14) shrinking to 0.8, in on the chrome
  spring growing from 0.8. Close is the same walk back. Reduce Motion: the glass cuts,
  the faces cross-fade where they stand. Rejected after frame study: a staggered roll
  from the thumb (the glass vanished, then re-formed as uneven blobs that metaballed
  into each other) and glyphs sinking while emoji rose (busy, a slot machine).

- **The board steps back** (`Sources/CrossyUI/Around/`). One number, how far back it is,
  moves the board and everybody round it: under the fingers exactly, on a 0.36 s spring with
  no bounce without them, and either can take over at any moment. Three tenths of the way,
  or a flick, is enough to mean it. People come out from under the board's edges and go back
  there. One light tick as the board settles away from a person's own press or pinch, and
  one as a color is taken; nothing else. The free colors have a number of their own, so the
  board is not drawn again while they move: they slide out from under it in one wave, both
  ways round from your own place, on a 0.5 s spring, and go back on a 0.36 s one, and a press
  turns them round where they are. They are 0.68 of a person's place with 44 pt to hit. What
  is free is asked as the board steps back, so a press never waits for it. Reduce Motion: a short fade out and in, and nothing
  grows, shrinks or travels. The drawing says what the seats are; no word on screen does.

- **The clue list unrolls over the keys** (17.4, `design/solve/UX.md`): the slot's
  glass holds its top edge and its bottom edge travels down to the safe-area bottom on
  the melt's own walk (finger-tracked while dragged, one settle on release). The deck
  is covered, not pushed: masked away above the moving edge, so the keys vanish under
  the glass as it passes. The list fades in late, already scrolled to your clue. Reduce
  Motion: a cut, the melt's existing treatment.

**Reaction stickers: one loud entrance** (PRs #257/#258, on the web substrate
#245/#247/#250). An ephemeral emoji reaction enters iMessage-loud and nothing else:
fade in small, balloon to 1.9x, a decaying tremble, then settle. A second reaction of
the same emoji coalesces by replaying the whole gesture, never a quiet bump. This
retired the earlier spring slap and the 1.16 pulse; the keyframes converged byte for
byte with the web's, so the entrance is one grammar across clients. The compositor
law: animate the transforms of ONE pinned, rasterized layer, never re-render the
sticker per frame, and every keyframe track ends at identity, so a coalesce or a
settle leaves a clean transform. Native emoji only, no bundled assets (#245). Reduce
Motion cuts the balloon and tremble to a plain fade.

## 8. Signature moments

- **The mosaic.** On `gameCompleted`, every letter tints to its writer's color: the
  solve's fingerprint, who carried the theme, who cleaned the corners. It holds for
  a breath, then the letters settle back to ink while the crisp color melts into a
  blurred field that stands (ratified 2026-07-17, the wash-blur study: gaussian
  radius 20/36 of the cell module, alpha 0.5, on all platforms; owner tints at full
  saturation, edge cells overscanned past the frame, the layer clipped to the
  board, ink and blocks crisp above). The completed board keeps the fingerprint as
  a soft color field, its record (web parity: the reveal arc ends standing, never
  back at plain ink), and a reconnect into a completed room wears the settled field
  without replaying the celebration. Derived entirely from the event log. This is
  the celebration's centerpiece. A restrained confetti drift rides the same instant
  (owner ask 2026-07-11, amending this section's original no-confetti rule):
  roster-colored flecks between paper and glass, deliberately quieter than the
  web's, skipped whole under Reduce Motion, muteable by one constant (the ID-1
  pattern, `AttributionSwitches.completionConfettiEnabled`).
- **The isolation filter** (retired with the Analysis panel, root ROADMAP 18.5.6).
  A legend row isolated one solver's hand on the settled record: a crisp spotlight at
  the settled weight, everyone else's recessed toward paper. The endgame's Story now
  answers "who did this word". After the settle the endgame takes the board
  (ENDGAME.md section 3).
- **The clarity beat.** During the mosaic, all standing glass momentarily clears,
  then refrosts as the stats arrive.
- **Honest weather.** Three connection states, three registers (PROTOCOL.md
  section 7): live is a calm dot, resyncing is a breathing dot, reconnecting dims
  the room with a quiet countdown; the non-live registers hold back until the
  state has stood 2 s (`RoomWeather.reconnectOverlayGraceSeconds`), so an edge
  recycle never flashes them. Never a modal, never a spinner over the grid.
  The weather lives in the time pill (owner ruling 2026-07-10): the dot and the
  countdown sit beside the ambient clock, one pill for the room's vital signs.
  At a terminal status the weather stands down (a finished room's connection is
  not a vital sign): completion seals the pill with a quiet check beside the
  frozen clock; an abandoned room keeps the bare frozen clock. The swap rides
  the chrome spring; Reduce Motion cuts it.
- **The island.** Quarters (owner ruling 2026-12-14): Crosstopher's flat mark
  leads, asleep, and the room's fill reads as a whole percentage and four quarter
  bars, black glass. Compact is him and the percentage (the clock before any
  progress); minimal is him inside a thin progress ring; expanded puts the crew
  leading and the clock trailing over a card of him, the headline (the room's
  name) over the counts, the percentage, and the bars; the lock screen banner is
  the same card with the crew and the clock in a row beneath. He wakes, eyes only,
  for a beat when something happens while the person is away: 8 s for a join (a
  connected puck the game has never shown), 10 s at half and at three quarters,
  15 s from the completion stamp at the finish, the headline naming the beat. Each
  milestone fires once per game, a higher beat takes over a lower one, an abandoned
  room puts him to sleep, and Reduce Motion keeps him asleep. The rules are
  `IslandWake` (CrossyProtocol); the memory between renders is one book per App
  Group, seeded by the app as each island starts so nothing the person watched
  happen can wake him. A render is the island's only clock: he wakes on the render
  a push causes and sleeps on the next one after the beat. The timer ticks
  natively from `firstFillAt` with zero updates (root DESIGN.md D15). Push updates
  dress the same object (owner rulings 2026-07-11): chrome stays achromatic, color
  stays with the pucks and his gold cell, and the roster colors arrive render-ready
  in the content-state. Away members sit at the 0.38 register. The island is born
  live: it starts carrying the room's real state at the moment of
  backgrounding (the resolved cluster, the confirmed fill counts, live presence),
  so it renders live data at zero seconds and the server takes over over APNs from
  there. The attributes snapshot is the fallback the system falls back to when it
  has no content-state to render; that fallback hides progress, no percentage, no bars, no ring.
  Completion flips terminal: every puck at full, the
  bars full, the ring closed, the percentage at 100, the headline reads "Solved together", and the
  timer freezes at `completedAt` minus `firstFillAt`, a static string, MM:SS under
  an hour and H:MM past it, never three sections. An abandoned room freezes where
  it stood, no celebration. Stale is law: a stale content-state drops everything
  push-fed to the away register while the timer stays full white, computed on
  device, unable to lie.

### The crew's floor

A crew's solved puzzles round its table, over the whole screen (PROTOCOL.md section 12d, "Puzzles laid out").
`CrossyFloor` decides how everything moves and `CrossyUI/Floor` draws it and takes the fingers. The way in is a
picture of the floor over the solved puzzles on the crew's page. A server with no stones in its answer has no
floor, and the page then has no picture and no gap where one would be. Over the picture the last sixteen are in a row
(`CrewLatestRow`), the last solved first, and a press takes that one up in the crystal. Once a crew has solved something
its table on the page is smaller, so that the picture still begins on the first screen.

- **The crystal is the one thing to learn.** Slid, it bends and lights what is under it. A pressed puzzle has the
  crystal come to it and take it up. Set back on the table, it lights the whole floor and every puzzle plays, one
  after another in the order they were solved; any touch stops that. Pressed where it stands on the table, the
  table comes up to be turned by its rim, twelve puzzles to a turn, and the floor is as it was then.
- **A turning finger moves the table's angle and nothing else.** The view keeps still from the moment the rim is taken
  until the table is home, since a table that moves under a finger turns itself. The angle is measured about where the
  table will stand, and the finger pulls it by a string of 0.6 points, so a finger at rest is at rest. Puzzles are
  counted off the angle with some give and then go or come by themselves, one tick each. An animal goes with its
  puzzle, and nobody walks to another until the table has been still for a moment. `FloorTableTests` has all of it.
- **Nothing comes up through a chair.** The table that is up stands over the puzzles round it, so a puzzle that goes
  sinks and fades into the ground and one that comes rises from there, never above where it lies (`FloorFurniture`).
  Whatever turns over as it plays is drawn under the table and its chairs too, and an animal is wholly before a chair
  or wholly behind it. A chair kept for somebody who has not come is whole, and of frosted glass.
- **The rim says that it turns:** a dimple for a finger, ribs round the edge, and the way back cut beside the dimple. A
  small brass stop shows where the dimple comes home to. The first time somebody comes the rim rocks ten degrees and
  back once the floor is at rest. It is a hint: the table stays down, and the crystal is the first thing to touch.
- **The bell** is a hotel's and the website's too, brass on a tall porcelain foot, in the corner under the floor. There is
  no free ground beside the table at most counts, and it may never stand on a puzzle. It leans back, so that it is seen
  from its front, and is not there close up. The mark on its foot says whether there is sound.
- **A slow hand shows a month** (`FloorRings`). At rest nothing says when a puzzle was solved. Slid slowly, or with a hand
  that rests on the table or turns its rim, the lights go down on every puzzle but those of one month: the one of the
  puzzle under the crystal, or the one the rim stands at. The month's name stands large at the top, where the crew's
  was. It is lit and never outlined, and only how much light there is changes, so no colour does. A puzzle is of the
  month it was solved in, by the phone's own calendar and time zone, wherever it lies; where all are of one month
  nothing dims. A throw, an animal getting up and a puzzle taken up show none, and what is lit goes at once for them.
  There is one low tick as a month changes. Nothing at rest says so: until somebody has seen a month it shows to a hand
  half as quick again and stays two and a half seconds. The numbers are all in `FloorRings.Numbers`, and a debug build
  changes them on the phone (`RingsPanel`), from the lab's menu or under the frame times.
- **As it comes up** into the hand a puzzle swings a little past flat and settles, since it has another side.
- **In the hand** a puzzle turned to the right shows its back, which is the evening as a record (`design/crews/LONG-
  PLAYER.md`): one line that winds in from the edge, a length of it for each square in the colour of whoever placed
  it. It is the same picture as on the web, from the same numbers. At rest it is as wide and as tall as the front,
  which the crystal makes larger, so it grows as it turns, by the angle and by no clock, and its corners go out over
  the crystal's rim (`backHalf`). From there it goes on round to its front, or back as it came. Up and down tips it
  with the finger whichever side is seen. It is baked from the moment the puzzle is asked for, never on the main
  thread, and is the clay alone until it is there. To the left its squares come off again, the last first. A press
  that is kept up gives, and opens the room; a short one only gives a little. For somebody who had no seat it stops,
  hard, and the card says why.
- **Home to the floor** is one movement by one clock (`FloorHome`): down, flat, level and whole, each slowing to nothing
  where it was, and the puzzle in the glass is the one on the floor all the way, so nothing is seen of the crystal
  handing it back. A finger may catch it on its way. The rules for this and for turning are
  `design/crews/PUZZLE-IN-HAND.md`'s.
- **One material, one light.** Slabs, table, bell and animals are lit by the same sun, sky and lamp. What the
  glass does with light is worked out from its shape: the light beside it is a net of rays let fall on the floor,
  and its shadow is its own outline. There is no sparkle, no glow painted on and no grain.
- **The feel is approved** (`docs/design/brand-log/2026-12-26-iphone-floor.md`) and pinned by `FloorFeelTests`:
  how the crystal follows and glides, each haptic, and the light. A change to one wants a phone in a hand.
- **Distances a hand feels are in points, not in squares,** so a throw is the same throw at every count, and the
  crystal, the table and the animals are never too small to take hold of or make out.
- **Nothing is drawn at rest.** A frame is drawn only while something moves; the tip of the phone moves the light
  a little and counts as moving. Where a phone cannot keep up it draws fewer points, never fewer frames.
- **Never bare ground.** Frames are asked for when everything a frame needs is there, in whatever order it came
  (`FloorStart`). With none seen on the screen in a few seconds everything is made once more from nothing, and
  after that the puzzles are shown as the list on the crew's page. What only finishes the picture, the light the
  crystal gathers and its finer shoulder, is compiled last and done without where it fails (`FloorKit`). A debug
  build writes each step, its time and its error over a floor that is late, and three fingers show them on one
  that is not.
- **Sound** is off until the bell is pressed. It is remembered on the
  phone, silent with the ringer switch, and made from sums: struck clay on the scale the TV rings on.
- **The floor keeps every swipe** on its screen, so the back button is the way out.
- **VoiceOver** has the table first, whose value is the day it is turned to and whose actions are Play every
  puzzle and Show all puzzles, then the month in the light as a value to go up and down, then Sound as a switch, and then every puzzle, the last solved first. A puzzle in the hand has its
  own actions and a value for how much is filled in; the escape gesture puts it back.
- **Reduce Motion:** no glide and no rocking, puzzles that fade as the table turns, no swing as one comes up, no hint from the rim, no turning over in the performance, only the picture at the end
  fading in and out, and the phone's tip moves no light.
- **To try it with no crew,** a debug build opens it on made-up puzzles, 1 to 200, with `crossy://debug?floor=1`.
  Three fingers tapped on the floor show how long its frames take. `FLOOR_STILLS=<folder> swift test --filter
  FloorStills` draws pictures of it on the Mac.

### The Studio

Making a crossword (`design/studio/PHONE.md`), laid out as the solving room is and made of its parts: the
room's letter keys, its glass, its bands. `CrossyStudioUI` draws it; `StudioLayout`, `StudioCamera` and
`StudioScene` in CrossyUI are its numbers.

- **The way in is the system's button for a bar,** with the Studio's name, on the line of the title Puzzles and as
  tall as the back button of the page it opens. Only an account that has the Studio sees it. There is no tab.
- **Three things in the top bar:** back, the step, and undo, the same in every step. The step is a menu (owner,
  2026-12-30, of the four in a row: "can the top bar just be a dropdown instead? feels non scalable here"). It
  says where the maker is and what is left there, and opens to every step with what is left in each.
- **The grid never changes size by itself.** Only a pinch does that. What covers the grid slides it. Enlarged,
  it goes on up behind the glass of the bar, to the top of the screen.
- **One card, in one place, in every step.** Its first line is words and its second is buttons. What is said
  takes the words' place and never a button's, and leaves with the next press.
- **Rows pass behind the card's glass** and are gone by its upper edge, so nothing shows between the card and
  the grid. A step's main button stands on the ground at the foot, just over the home indicator.
- **One filled button at a time:** Autofill, or what the card offers, or the button at the foot.
- **A suggested black square is a smaller gray tile,** loose in its square, which grows to fill the square when
  it becomes the maker's. At night it is a smaller black tile.
- **Letters and squares move from where they are,** so a change can be made halfway through another. With Reduce
  Motion they fade in place, and nothing waits for anything else.
- **A finger that aims has a lens over it,** the text loupe's idea, until the squares are large enough to press.
- Its grounds are Studio by day and Observatory by night, whatever theme a person chose for solving. The board's
  gray, green and gold are told apart on those two alone.
- **VoiceOver** has every square with its place, its letter and its entries, the step with what is left in it, and what
  is said as it is said.

## 9. Decision log

Format follows the root decision log. ID-1 through ID-5 were ruled by the owner on
2026-07-10. This log is not complete for room chrome: the check-vote surface's law
lives in `design/check-vote/UX.md` (the two keys, U11).

- **ID-1 Attribution at rest is ink** (adopted 2026-07-10). Letters never carry
  color at rest; the only person-marker on the board at rest is the presence puck
  in the cell corner. Color in motion (the flash) and at completion (the mosaic)
  stay for now, each behind a single constant, cheap to mute: the owner reserves
  judgment until they are seen on device. Rejected: persistent per-writer letter
  tint (a lively room becomes noise, and the mosaic loses its reveal).
- **ID-2 The timer is ambient** (adopted 2026-07-10). Small, tabular, in the room
  bar; it becomes the headline only at completion. It is shared and social, not a
  whip. Before the first fill it reads 0:00 quietly (the timer starts at first
  fill, root DESIGN.md D15).
- **ID-3 Ground follows system appearance; screenshots lead Observatory**
  (adopted 2026-07-10; reaffirmed the same day). The owner briefly considered
  shipping one ground, then ruled both stay for v1 once the two renders were
  side by side: the app follows system light/dark. Nothing may hard-code either
  ground's values past the token layer. Amended 2026-12-19 (owner): System stays the
  default, and Settings, Colours offers Light and Dark on this device too.
- **ID-4 The key deck is clear glass pucks** (adopted 2026-07-10, hardware-gated).
  Build the acrylic deck per SP-i2; if it proves too much in hand, revert to
  Studio-quiet keys, the named alternate. **Hardware-confirmed 2026-07-10: the
  owner ran the SP-i2 rig on device and ruled for the glass.** Below iOS 26 the
  pucks render as the section 4 blur-material fallback. Geometry amended 2026-12-05
  (owner ruling, Home Row, `design/solve/UX.md`): the glass stands, but the SP-i2 rig's
  three rows at 53 pt (the 2026-07-10 on-device height ruling) and the 30 pt lift
  give way to four rows at per-class heights (44, 50, 53) placed at the system
  keyboard's rows.
- **ID-5 Copy is plain and warm** (adopted 2026-07-10). Common words, controls that
  say what happens, no metaphors on controls, nothing precious. The spectator
  upgrade reads Join in. Lexicon in `apps/ios/EXPERIENCE.md` section 5.
- **ID-6 One app, two grounds** (adopted). Studio chassis, Panton blood, Observatory
  nights; no third identity.
- **ID-7 The game is a Live Activity** (adopted; staging in `EXPERIENCE.md`
  section 4).
- **ID-8 The roster is curated** (adopted). Twelve paired colors, hash-indexed;
  values tune on device, structure is fixed.

## 10. Open items

- Glass APIs verified by SP-i1 (2026-07-10, reports/spikes/sp-i1-glass.md), closing
  the root DESIGN.md section 15 item: glassEffect, GlassEffectContainer, and
  interactive glass are real and compose; the melt is a single persistent surface
  interpolating frame and corner radius; glassEffectID matched-geometry swaps snap
  in the simulator (device recheck 2026-07-10: irrelevant for tap-opened pill
  panels, which now ride system presentations per section 4's amended morph
  grammar; the swap remains unbuilt-on for scrubbed morphs); system sheets never
  morph, so panels are custom overlays. The fallback stands: crossfade, never a
  modal. One caution
  for the deck: container spacing metaball-fuses adjacent keys, so the deck uses
  tight spacing or its own container. Reduce Transparency could not be driven
  headlessly in the simulator; the solid fallback is built and verifies on device.
- Device tuning pass (rims and the dark board tones were tuned in the simulator and an
  offscreen render, 2026-12-05, not yet on hardware at low brightness): roster contrast on both grounds, glyph weights, flash curve,
  haptic strengths, deck feel (ID-4).
- Exploration artifacts (direction board, glass plan, 2026-07-09) are linked from
  the PR that introduced this document; they are exploratory, this document is
  normative once merged.
