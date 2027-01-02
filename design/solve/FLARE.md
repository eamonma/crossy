---
status: normative
---

# Calling the room: the flare

Owner direction, in their words: "i think the foundational interaction should be \"i am here,
look at me\"", for "calling a discussion for a particular one", held "for fixed moment", "a
moment and easily ignored". It "should definitely highlight the clue and position", it
"should get a way to go to clue highlight", and it never moves anyone else's cursor. "pulse
is very not salient for a busy board." The room's TV shows it too.

This document is the shared behaviour the web, iOS and Android build from. It owns what a
flare does and when; each platform owns its own joinery. The web UI is not a visual spec for
the phones, and nothing here asks a platform to copy another's look. The wire is PROTOCOL.md
section 9 (`flare`), pinned by `vectors/flare/`, and is not restated beyond what a client
needs. Final strings live in `copy/room.yaml` under `room.flare`, and the clue's names in
`copy/solve.yaml` (`solve.clueTag`, `solve.clueName`).

"Flare" is the code's word. A person never sees or hears it. On screen a person calls the room,
and the room sees that someone is here.

## The point of view

A flare is a hand raised at the table, not an alarm. It has to win one glance on a board full
of cursors, letters and stickers, which a pulse cannot: a pulse is one more moving thing. So a
flare does three quiet things at once. The board steps back for a breath, the called word and
square come forward in the caller's colour, and a line outside the board says who and where.
Then it leaves on its own. Nobody's cursor moves unless they choose to go, and nobody's typing
is ever interrupted.

## The rules

Each rule is a pass/fail test. F-numbers are stable; cite them in tests and reviews.

### Sending

**F1 The button.** A call button sits at the end of the reaction row, set apart from the emoji
(a gap or a rule, the platform's choice), so it never reads as a sixth reaction. Its face is the
sender's own marker, their initial on their colour (the identity roster's slot, as their avatar
puck shows it), so it reads as "me". Spoken label `room.flare.button`.

**F2 Who has it.** Only a host or a solver, only while the game is `ongoing`. A spectator has no
button. It leaves the moment the game completes or ends, mid-hold included.

**F3 Hold to send.** A hold of about 500 ms sends, with a visible fill that tracks the hold.
Releasing early cancels and sends nothing. A plain tap sends nothing and shows
`room.flare.holdHint` for a moment. Under VoiceOver, TalkBack, Switch Control or Voice Control,
activating the button sends at once: assistive activation is already deliberate, and a hold is
hard to perform there.

**F4 What it sends.** The sender's current cursor square and direction, as `flare {cell,
direction}`. It moves nothing on the sender's own board. If no word runs through the cursor's
square in the current direction, it sends the other direction, which always has one; the
sender's own direction does not change. The menu of a held clue calls the room to that clue instead, which
may not be the one the cursor is on; which square it then sends is A7 of `ASKING.md`.

**F5 After sending.** The button rests for about 8 seconds, visibly at rest, and does not send.
The rest is longer than the server's limit of one per 5 seconds on purpose, so a well-behaved
client never meets the limit. While resting its spoken value is `room.flare.resting`. The
sender sees one quiet line, `room.flare.sent` ("Called the room to 12 Across"), for about 2.5
seconds, where the platform shows its other quiet lines. A phone plays one light haptic on send.
The sender's own board shows no marks: their cursor is already there. When somebody of the
room is away, the same line also shows their faces and stays longer, so the sender can ask one of them
(A8 of `ASKING.md`).

**F6 A key on a computer.** Desktop web also sends from the keyboard, holding a key for the same
500 ms. Which key is open: the web client picks one against the shortcut catalog
(`apps/web/src/shortcuts/catalog.ts`), outside the letters and digits, which type, and outside
`/`, `?` and `!`, which react. Its tooltip is `room.flare.keyHint`. iOS and Android with a
hardware keyboard may take the same key; nothing requires it.

### Receiving, on a phone or a computer

**F7 Pinned.** A flare marks the square and direction it was sent with. It does not follow the
sender's cursor afterwards, and it is not moved by any letter typed into the word.

**F8 Two marks.** The called word is washed in the sender's colour, a tint of their roster slot
over each square of the word. The called square itself is solid in the sender's colour with
their initial, as their avatar puck shows it. Letters in the word stay legible: a letter keeps
at least 4.5:1 against the wash in every theme, light, dark and tinted
(`design/solve/ACCESSIBILITY.md`). Where the called word crosses the viewer's own cursor square,
the viewer's square keeps its own look.

**F9 The duck.** For about one second the rest of the board steps back, then recovers: about
150 ms down, about 600 ms held, about 250 ms back. Everything dims except the called word, the
called square, and the viewer's own current word and square. What dims is the board's
treatments (other cursors, highlights, stickers, square grounds), never a letter's legibility:
every letter keeps the same 4.5:1 floor throughout. The duck is a state of the board, built so
other features can call it later: a request names the squares that stay forward and how long,
one duck runs at a time, and a newer request replaces the one running. A flare is its first
caller. A clue that names another clue makes the board step back too, by its own rule and for as long as
the clue is open; `SALIENCE.md` says how the two meet, and nothing in this rule changes for it.

**F10 How long.** The marks hold for about 5 seconds from the flare's arrival, then fade over
about 300 ms. A dismiss, a newer flare (F13), or the game leaving `ongoing` clears them at once. The line may be
done sooner. The clue comes first: nothing stands over the clue once somebody is solving (A27 of `ASKING.md`). So
where the line has the clue's place, which is the dynamic clue bar of an iPhone, it has it until the first press, and
is small at the bar's end for the rest of its time.

**F11 The line.** A line outside the board, never over the board or the keys, says who and
where: `room.flare.here` ("Mara is here"), the clue's short label (`solve.clueTag`, "12A"), and
the clue's text cut to fit on one line. The person comes first: where there is no room for all of it the clue's text
goes before any of their name, and "is here" is never cut. Its appearance moves no other element: no board, key
row or clue bar shifts to make room. It lives as long as the marks, whole or small (F10). On iOS this is people moving
under Home Row's L3, not chrome (`design/solve/UX.md`).

**F12 Go, and back.** Activating the line moves the viewer's own cursor to the called square
and direction, exactly as if they had put it there (their `moveCursor` goes out as usual).
Its spoken label is `room.flare.goTo` ("Go to 12 Across"). After going, the same line offers
`room.flare.back` ("Back to 3 Down") for about 4 seconds, returning the cursor to the square and
direction it left. Small, a press on the line goes there as well. On an iPhone the way back is small too, so that
the clue somebody went to can be read. The line can be dismissed at any time (`room.flare.dismiss`), which clears
the line and the marks on this screen only. When the called word is already the viewer's
current word, the line shows without the go action.

**F13 Never by itself.** A flare never moves the viewer's cursor, selection or direction, never
takes focus from the board or the keys, never opens or closes anything, and never swallows a
keystroke. A key pressed while a flare shows types as if it were not there.

**F14 One at a time.** A room shows one flare at a time. A newer flare for a different word
replaces the one showing: the old marks and line clear, the new ones arrive, and the duck runs
again. A newer flare whose square and direction fall in the word already showing joins it: the line
names everyone calling it (`room.flare.here` with the names joined by `common.list`, "Mara and
Jun are here"), each caller's square is solid with their own initial, the wash takes the newest
caller's colour, and the 5 seconds start over. A second flare from someone already in the line
moves their square and restarts the time.

**F15 Whose flare.** A flare whose `userId` is the viewer's own (sent from their other device)
shows nothing. A flare whose `cell` is not a playable square of the puzzle shows nothing. A
sender with no known name shows as `common.someone`. A sender who disconnects while their
flare shows does not clear it.

**F16 Nothing queues.** A flare that arrives while the board is not on screen (a sheet or the clue
list over it) shows nothing and is not kept for later. A flare is
never in a snapshot, so a screen that connects or reconnects mid-flare never sees it. Both are
accepted.

**F17 Reduced motion.** No duck animation and no dip. The marks and the line arrive with a cut,
or a fade of 150 ms or less, and leave the same way.

**F18 Spoken.** VoiceOver and TalkBack speak `room.flare.announce` ("Mara is here, on 12 Across:
Giver, no strings") at low priority, queued behind and never over the person's own typing, the
same priority as reactions (`design/solve/ACCESSIBILITY.md`). The line is reachable in the
reading order after the dynamic clue bar, with its go, back and dismiss actions. A joined flare (F14)
speaks once more with the new names.

### On the room's TV

**F19 The TV.** A screen seat receives every flare. For about 8 seconds the roll steps back and
the caller takes its place: their name in their colour (`room.flare.here`), the clue's number and
direction, and the clue's full text, set for reading across a room. The called word is lit on
the TV's board in the caller's colour, with the called square solid. No duck: the TV's board is
already calm, and the roll stepping back is the TV's way of making room. F14 holds: a newer flare
replaces, the same word joins. Under reduced motion, the same cut or short fade as F17. Nothing
on the TV is interactive and nothing is sent back.

## What this does not do

- It never moves another person's cursor. Going is always the viewer's choice (owner: "no").
- No sound, no badge, no count of flares, no history. Missed is missed.
- It is not recorded and plays no part in the endgame or its replay. The button is gone once the
  puzzle is solved.
- No pulse, no ring, no flashing. Salience comes from the duck and the two marks.

## Tests each platform owes

Each platform pins, by F-number, at least: F3 (a tap sends nothing; a hold sends exactly one
flare; an early release sends none), F4 (the cell and direction sent, the other direction when
none runs), F5 (no second send while resting), F7 and F13 (a flare moves no cursor and a
keystroke during one types normally), F10 and F14 (the clock, replace and join), F15 (own and
unplayable flares ignored), and F17 under reduced motion. The wire is the vectors': each
platform's decoder reads `vectors/flare/receive.json`.

## Open questions for the owner

- The desktop key (F6), chosen by the web client against the shortcut catalog.
- Whether a joined flare (F14) should keep the first caller's colour on the wash instead of
  the newest caller's. This document picks the newest, so the most recent call reads loudest.
- Whether a flare from the viewer's own other device should show (F15). This document hides it,
  since the sender already knows where they are.
