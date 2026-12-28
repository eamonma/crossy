---
status: normative
---

# Rebus: several letters in one square

Owner direction, in their words: "let's get a guy to fully redesign and implement rebus on all
platforms. it needs to prioritize ui and ux."

This document is the shared behaviour the web, iOS and Android build from. It owns how a solver
starts, composes and finishes a rebus entry, and how a rebus square draws everywhere a square
draws. Each platform owns its own joinery and material; the web UI is not a visual spec for the
phones. The wire is unchanged: a value is `^[A-Z0-9]{1,10}$` and "multi-character values are rebus
entries" (PROTOCOL.md section 3); the comparator accepts the full string or its first character
(DESIGN.md D12). Final strings live in `copy/solve.yaml` under `solve.rebus` and in
`copy/keyboard.yaml`.

## The point of view

A solver meets a square that needs more than one letter, usually on a Thursday, often without
knowing the word "rebus". The least they should need to know is that there is a key for it, and
the key is on the keyboard they are already typing on, never behind a More menu. The least they
should need to do is press it, type the letters, and carry on: no field to aim at, no mode to
remember to leave, nothing changed if they open it by mistake.

So the entry happens where the eyes already are. A small card, the lens, stands beside the square,
off the word being solved, with the letters at a size you can read at a glance; the square beneath
it shows exactly how the letters will rest. Leaving it any way at all keeps what it shows, except
Escape, which cancels as Escape does everywhere else, and emptying it. Opening one by accident and
closing it changes nothing.

At rest, a rebus square sets its letters on a type ladder: one line up to four letters, two lines
from five, so ten letters stand at about a third of a single letter's height instead of a thread.

## What the solvers taught

From the well-known solvers (sources in the lab notes below; NYT's own pages could not be fetched
and are marked so):

- Every phone complaint traces to the control being buried: NYT's iPhone app hides it behind a
  More key, its Android app behind a three-dot key, Puzzmo's behind 123, Crosshare's on the
  secondary layout. People who never find it give up on the puzzle.
- Desktop solvers have muscle memory: Escape opens rebus on NYT, Crosshare and Puzzmo; Insert on
  Across Lite and XWord. Crosshare also cancels an open entry on Escape, the convention Crossy
  keeps.
- Across Lite composes in a tiny window over the cell; Crosshare composes inline in the cell; the
  NYT phone apps use a text box. Crosshare shrinks one line without a floor; XWord wraps past four.
- Nobody teaches it in the app. Help pages and blog comments do the teaching.

## The rules

Each rule is a pass/fail test. R-numbers are stable; cite them in tests and reviews.

### Starting

**R1 The key.** A Rebus key leads the bottom letter row, opposite delete and as wide, on every
phone keyboard Crossy draws: iOS, Android and the web's phone keys. Never behind a menu or a second
layout. Its legend is `solve.rebus.legend`, its spoken label `solve.rebus.start`. On the web's
phone keys it takes the slot pencil held; pencil keeps its toggle in the room's bar.

**R2 Hold a square, on the website and Android.** On a touch screen, a press held about 450 ms on a
playable square opens an entry there, moving the cursor to it (direction unchanged). A finger that
moves more than a few points first is a pan or a swipe, not a hold. The lift after a hold does
nothing more: it never also turns the cursor. On an iPhone a held square asks somebody about its
clue instead (`ASKING.md` A1), and R1's key opens an entry on any square, one that holds a rebus
already included.

**R3 The keyboard.** With a hardware keyboard, Escape and Insert open an entry on the cursor's
square. Escape keeps its topmost-first duty: it closes an open fan, clue list or reaction ring
first, and opens an entry only when nothing else is open. The web lists both in its keyboard
shortcuts (`keyboard.shortcut.rebus`).

**R4 Who and when.** Only a host or a solver, only while the room is `ongoing`, only on a
playable square. A spectator and a finished room have no key, no hold and no shortcut.

### Composing

**R5 It opens holding the square's value, selected.** An empty square opens an empty entry. A
filled square opens with its value shown selected: the first letter typed replaces it, and
Backspace clears it, as in any text field.

**R6 The lens stands beside its square, off the word.** For an across word it stands above the
square, or below it on the top row; for a down word, beside it on the side with more room. It is
flush with the square's own side near the board's edges and centred on it elsewhere, so it never
hangs off the board. It never covers the word being solved, only a strip of its neighbours. It
is ringed in the same colour as the ring its square wears, so the eye ties the two.

**R7 The square previews the result.** While an entry is open its square draws the entry's
letters exactly as they will rest (R20), in the mode they will be written in (ink or pencil), and
wears a ring. An emptied entry shows an empty square.

**R8 Nothing else moves.** The board, the clue slot and the keys keep their frames. The clue stays
in its slot: the clue being answered never leaves while you answer it. The lens's letters are a
fixed size for the board (about 0.62 of a square, never under 20 pt or over 30) and the lens grows
in width as they are typed, to ten letters.

**R9 The cap of 10.** An eleventh letter is refused. The lens's row shakes once, a phone plays a
light error haptic, and the lens shows and speaks `solve.rebus.full` ("A square holds up to 10
letters."). Under reduced motion it does not shake.

**R10 The board stays live.** Friends' letters, cursors and stickers keep arriving while an entry
is open. A friend writing the composing square changes nothing in the entry.

**R11 Keys while composing.** Letters and digits grow the entry. Backspace trims one letter. Space
does nothing. The pencil key and `.` flip pencil for the entry, which shows the change at once;
Shift never makes a letter pencil inside an entry, since the entry is one value in one mode. Every
other key that would type or move does what R12 and R13 say.

### Finishing

**R12 Done, and Escape.** While an entry is open the Rebus key is Done, a check mark, spoken
`solve.rebus.commit`. Done and Return or Enter write the entry and move the cursor on exactly as a
typed letter in that square would. On a computer the lens ends in a return mark that does the same.
Escape cancels: it closes the entry, writes nothing, sends nothing, and leaves the square holding
what it held and the cursor where it was, as an accidental start does (R16).

**R13 Moving away writes, then moves.** A tap on another square, an arrow, Tab, Shift-Tab, a clue
step, a clue list jump, a swipe and the direction key all write the entry first, then move where
they move. No typing advance follows: the move is the move.

**R14 What writing writes.** An entry equal to what the square held writes nothing and the cursor
stays. An empty entry writes nothing: emptying it is how you take an entry back. Otherwise it writes
its letters as one value, as one `placeLetter`.

**R15 Backspace on an empty entry closes it,** writing nothing, cursor in place.

**R16 An accidental start costs nothing.** Open then any way out, with nothing typed, sends nothing
and leaves the cursor where it was. A tap on the lens or on its own square keeps the entry open
(R18).

**R17 The room leaves.** A room that completes or ends, a seat that becomes a spectator, or the
board going away closes the entry without writing.

### Editing

**R18 Adding to a rebus.** A tap or click on the lens, or on the composing square, keeps the
selected value and puts the caret after it, so letters add to it.

**R19 Replacing.** Outside an entry a rebus square is a square: a typed letter replaces its whole
value, and Backspace clears the whole value, as for any letter. Writing over a friend's rebus is a
write like any other, with the conflict flash it always has. Pencil and ink rebus squares behave
the same.

### Drawing

**R20 The type ladder.** In the board's 36-unit square: one letter at 24 units on the 32 baseline;
two, three and four letters on one line at 17, 14 and 11.5; five to ten letters on two lines, the
longer line on top (HEA over RT), at 11, 11, 10, 10, 9.2, 9.2. Every rung shares the single glyph's
visual centre, so letters never jump up or down as an entry grows. Small capitals take about 3%
tracking. A platform may tune the sizes to its own face's advance, keeping the rungs and the
line breaks, and may keep its own single glyph's centre (Android's sits higher, clear of its pencil
underline) as long as every rung shares it and clears the clue number and the underline.

**R21 It always fits.** Every line fits the square's ink width (32 of 36 units), under the clue
number and above the square's foot, at every length to ten.

**R22 A friend's puck narrows it.** When a friend's puck stands in the square's corner, a rebus
value fits a narrower width (23 units, from 2 to 25) set toward the square's start, clear of the
puck, which begins at 25, instead of stepping aside as a single letter does.

**R23 Every state is the ladder's.** A pencil rebus is graphite, an ink one ink. The cursor, the
word wash, a friend's coat, a check's mark and a flare's wash colour the square as for any letter;
the ladder sits on top unchanged, light, dark and tinted.

**R24 Every square, everywhere.** The solve board, the TV's board, the TV's clue view, the
endgame's board, its word view and its replay all set rebus squares on the same ladder, scaled to
their square. None truncates, none runs one line past four letters.

### Teaching

**R25 Once, in a sentence.** The first time an entry opens on a device, and every time after
until the person has written a rebus square there once, the lens carries one line under its
letters: `solve.rebus.hint`, "A rebus square holds more than one letter. Type them all here." It
teaches the word and the act together. It is never shown again after the first write, and never
anywhere but the lens.

### Accessibility

**R26 Spoken.** Opening an entry speaks `solve.rebus.speech.empty` or
`solve.rebus.speech.value` with what it holds, then the first-time line when it shows. Each letter
and each Backspace speaks the entry's value again, politely, never interrupting the person's own
key echo. The cap speaks `solve.rebus.full`. A rebus square on the board reads its whole value
(`solve.grid.cursor`).

**R27 Actions.** The Rebus key carries `solve.rebus.start` or `solve.rebus.commit` with the
keyboard-key trait. VoiceOver and TalkBack offer Rebus as an action on the clue slot and on the
board. The lens is an element in the reading order after the board, labelled `solve.rebus.start`,
valued with the entry's speech, with Done as its action. Large Content Viewer covers the Rebus key
at accessibility sizes, as it does today (ACCESSIBILITY.md A4).

**R28 Reduced motion.** The lens arrives and leaves with a fade of 150 ms or less, in place, and
never shakes. The caret holds still instead of blinking.

### The room's TV

**R29 The TV draws, never composes.** A screen seat draws rebus squares by R24 on its board and its
clue view. Composing is local to the person composing: nothing of an open entry reaches the TV or
any other screen, since nothing of it reaches the wire until it is written.

## What stays as it is

- **The wire and the cap.** Values stay `^[A-Z0-9]{1,10}$`; ingest still rejects an answer over 10
  characters (`REBUS_TOO_LONG`). Ten covers every rebus in the reference corpus with margin.
- **First letter counts.** The comparator still accepts a rebus square's first letter (D12), so a
  solver who never learns any of this can still finish. Nothing in the app says so: telling people
  the first letter is enough would teach them to stop at it.
- **The word "Rebus"** on the key. It is the puzzle world's word, the one a puzzle's notes use and
  the one a search finds; R25 explains it at the moment of need. Plain alternatives ("More",
  "Letters", a glyph) either say less or collide with other keys.
- **Single letters.** Typing, Backspace, Space, pencil and navigation are unchanged outside an
  entry.

## The lab

`?demo=rebus` on the web (`apps/web/src/demo/RebusLab.tsx`) puts three directions for composing on
the real board, keys and entry state, with today's phones' behaviour for comparison. Driven at
390 by 844 and 1280 by 860.

- **Lens (chosen).** The letters stand where the eyes already are, at a size read at a glance, and
  never over the word in hand; the square under it shows exactly how the entry will rest.
- **Loupe (lost).** The square magnified in place over its neighbours, drawn on the ladder. Honest
  about the result, but it covers a square on every side, including the word's own neighbours and
  the crossing letters that tell you what the square holds.
- **In the square (lost).** No chrome; the square takes the letters, ringed. From five letters on a
  15 by 15 phone board the entry is about 8 px type typed blind, and an accidental start is easy to
  miss.
- **Clue slot (today on the phones, lost).** The clue being answered leaves exactly when it is
  needed, and the letters sit a board's height from their square.

Prior art, from a research pass on 2026-12-20: NYT's help centre (Escape enters rebus mode) and
solver comments on Rex Parker and Crossword Fiend; Amuse Labs' PuzzleMe help centre; Puzzmo's
player notes on inquirer.com; Crosshare's source (`app/reducers/gridReducer.ts`,
`app/components/Cell.tsx`); Down for a Cross's source (`GridControls.js`, `Grid/Cell.tsx`); Penny
Dell's Across Lite guide; XWord's solving docs; Stand Alone's Crosswords FAQ. Unverified: how NYT's
web player composes, commits and draws a rebus (nytimes.com refused automated reads).

## Tests each platform owes

Each platform pins, by R-number, at least: R5 (seeded and selected; first letter replaces;
Backspace clears), R9 (the eleventh letter refused), R11 (Space held, Shift not pencil), R12 (Done and
Return write and advance as a letter; Escape cancels, sending nothing, the square and the cursor
unchanged), R13 (a move writes, then moves, no advance), R14 and R16 (unchanged and
empty entries write nothing; an accidental start sends nothing), R15, R17, R20 to R22 (the ladder's
rungs, breaks and fit), R1 (the key's place and its Done face), R2 (a hold opens, a moving finger
does not, the lift does nothing more; on an iPhone, no hold), R3 (Escape and Insert open), and R25 (the line
shows until the first write).

## Open questions for the owner

- Pencil on the web's phone keys gives its slot to Rebus (R1) and lives in the room's bar there.
  The alternative is a narrower pair of keys sharing the slot.
- The first-time line shows until the first write (R25), which may be several openings for someone
  who opens it by accident. The alternative is exactly once.
- Whether friends should see that someone is composing a rebus. That needs a wire change and is not
  made here.
