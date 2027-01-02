---
status: normative
---

# Asking one person about a clue

Greg is stuck on 36 Down and Leon is away. Greg holds the word and picks Leon. Leon's phone says "Greg
asked you about 36 Down", with the clue under it. Pressing it opens the room on 36 Down. If the
notification never comes, Leon finds 36 Down marked with Greg's face when they next open the room, and home
says so on the room's card. The mark is Leon's alone, and goes when the clue is filled in. Greg can ask about
a clue that is filled in already, when the doubt is about the letters, and then the mark goes once Leon has
been on it. Leon can dismiss either kind at any time, and Greg never hears of it.

This document is the shared behaviour the web, iOS and Android build from. It owns what asking does and
when; each platform owns its own look, and the web is not a visual spec for the phones. The wire is
PROTOCOL.md section 12h, pinned by `vectors/asks/`, and is not restated beyond what a client needs. The
words are `copy/asking.yaml`, the calling line is `room.flare.*`, and a clue's name is `solve.clueName`.

"Ask" is the word for one of these in the code and in this document. On screen people ask, and nothing is
called an ask.

## The point of view

A flare is a hand raised at the table (`FLARE.md`). It reaches whoever is here, and it is gone in five
seconds. An ask is a note left at one person's place. It waits, it is for them alone, and it says what it
is about. Two things follow. It is quiet for everybody else, so nobody at the table is told that a note was
left. And it is quiet for whoever left it, who hears nothing back, because a note that reports whether it was
read is a demand.

A note at somebody's place is theirs to clear. So an ask never goes because time ran out, and never stays once
its reader has dismissed it.

One rule runs through every screen: hold a thing to see what can be done with that thing, in the platform's
own way of holding. The clue is the thing here, and its squares are where a hand already is.

## The rules

Each rule is a pass/fail test. A-numbers are stable; cite them in tests and reviews.

### Asking

**A1 Hold a square.** Holding opens a menu for one clue. Its heading is the clue's name and its text, in full.

- **On an iPhone** a held square of the board opens it, and the whole of the hold and the menu is the system's:
  the length, the haptic, the lift, sliding on to an item, the submenu and the way out. The word of the clue is
  what lifts, its squares as they stand. The clue is the one the cursor's direction gives the held square, or
  the only one the square has, filled in or not. As the menu opens the cursor moves there. Holding a clue, in
  the clue bar or in the clue list, does nothing of its own.
- **On the website** a right click on a square opens it, or a finger held on one for about 450 ms, and the menu
  is the site's own menu, with its submenu. The browser's own menu, selection and callout stay away from the
  square. Which clue it is about, and where the cursor goes, are the iPhone's. A clue held or right clicked in
  the clue bar or the clue list is the browser's.
- **On Android** a finger held on a square for about 450 ms opens it, with the platform's long-press haptic, and the
  menu is Material's own: under the row of an across word and beside a down word, so the word stays in sight. The
  people of the crews are a page further in, and Back goes to the first page before it closes the menu. Which clue
  it is about, and where the cursor goes, are the iPhone's. Holding a clue, in the clue bar or in the clue list,
  does nothing of its own.

**A2 What still works.** A tap, a pan, a pinch and a flick on the board do what they
did, and so does a tap on a clue. A finger that moves first pans or flicks, and the menu never opens during a
pan or a pinch. A square is no longer held for a rebus: the Rebus key and the keyboard open one
(`REBUS.md` R1, R3). Holding the call button still calls the room (F3).

**A3 What is in the menu,** in this order, and nothing else of this feature's:

1. `asking.menu.everyone`, the call to the room (A7).
2. `asking.menu.people`, and under it everybody else of the room, by face and whole name: those who are
   not connected first, then those who are, each in the order they joined. Spectators and guests are among
   them. The reader is not. Somebody connected can be asked too, since a laptop left open on the room is
   connected and nobody is at it.
3. `asking.menu.crews`, which opens a list of the people who share a crew with the reader and have no seat in
   the room, by face and name, each once, with `asking.crews.note`.

A part with nobody in it is left out, its heading too. People asked into a crew who have not come in are not
in the list. An app works all of this out from the room's roster and `GET /crews`, and asks the server for
nothing new.

**A4 Who has it.** A host or a solver, while the game is `ongoing`, for any of its clues, filled in or not.
There is no menu for anyone else, in a finished room or on a black square, and a
right click there is the browser's. A menu that is open when the game ends closes.

**A5 Without holding.** A clue has a named action, `asking.menu.ask`, for VoiceOver, TalkBack, Switch Control
and Voice Control, on the clue bar and on each row of the clue list, and on Android on the board too. It opens the same choices in the
platform's own menu, moves no cursor and sends nothing. On a computer a right click on a square is the hold
(A1), and a key opens the menu of the current clue and moves no cursor, found against the shortcut catalog
(`apps/web/src/shortcuts/catalog.ts`) by the rules F6 gives: outside the letters and digits, `/`, `?` and `!`,
and not the call key. It is listed as `asking.menu.shortcut`.

**A6 Pressing a name asks.** One press sends `POST /games/{id}/asks` and closes the menu. There is no
second question and nothing to type. The request says whether the clue is filled in on the app's own live
board, which the server's can be a few seconds behind.

**A7 Everyone here.** The first item is the flare for the held clue, by all of `FLARE.md`'s rules but one.
F4 sends the sender's own square, which is on another clue when the clue held is not the current one. So:
when the held clue's word holds the sender's cursor square, the item sends that square with the clue's
direction. Otherwise it sends the word's first empty square, or its first square when none is empty, with the
clue's direction. The sender's cursor stays where it is, and their own board shows no marks (F5): the line
`room.flare.sent` names the clue. It rests with the call button (F5), and the item is visibly at rest
while it does. A menu item is pressed on purpose, so it sends at once and needs no second hold. It is left out
when nobody else is connected.

**A8 After a call.** A hold is never the only way to ask. When the sender's line `room.flare.sent` shows and
somebody of the room is away, the same line shows their faces, the most recently here first, as many as fit.
Pressing one asks that person about the clue just called. With faces the line lives about 6 seconds in place
of F5's 2.5, and does not leave while a finger, a pointer or the focus is on it. In the clue bar the first press ends it (A27). Without anybody away it is F5's
line, unchanged. Each face's spoken label is `asking.menu.person`. In the phone apps all of it is in
the clue bar, the faces beside the words.

**A9 "Asked Leon about 36 Down".** `asking.sent`, once, for about 2.5 seconds, where the platform shows its
other quiet lines, and one light haptic on a phone. Then nothing more: no mark on the asker's own clue, no
list of what they asked, no sign that anybody saw it. It shows when the server has answered `204`. There is no
state between the press and the line but the menu having closed.

**A10 When it is refused.** One quiet line in the same place. `RATE_LIMITED` is `asking.failed.soon` when
this app asked the same person in the last minute, else `asking.failed.often`; `CANNOT_ASK` is
`asking.failed.person`; anything else is `common.errors`. An app does not send again by itself, and never
greys out a person because they were asked a moment ago: a face that goes grey says something about somebody.

### Being asked, in the room

**A11 The mark.** A clue somebody asked the reader about is marked with the asker's face, as their avatar puck
shows it, in two places: on its row in the clue list, and on the clue bar when the clue is current. It
does not mark the board. It is not a count, does not move, and takes no room from the clue's words that they
need. Its words are `asking.tag` where there is room for them; the row's spoken label is `asking.asked`.

**A12 Several people.** One clue holds one mark, with the faces of everybody who asked about it, the latest
first, three at most and then a number. The names are joined with `common.list`. Somebody asking the same
again moves to the front and adds nothing.

**A13 When it goes.** The mark goes when its reader dismisses the clue (A26), with the game's end, or by itself.
How it goes by itself depends on whether its clue was filled in when it was asked about, which an ask keeps.

- **It was not.** The mark goes when every square of the word holds a value on the app's own live board, the
  instant it does, whatever the letters are. It comes back if a square is cleared while the ask still stands.
- **It was.** The mark stays, filled in or not, until the reader has been on that clue and leaves it, or leaves
  the room. On it is the cursor in the word, in the clue's own direction. The app then sends
  `POST /games/{id}/asks/visited`, once more after a `welcome` if that did not arrive, and their other devices
  follow at their next read. A clue asked about again as they leave is marked again.

A clue asked about in both ways holds one mark, with the faces whose asks still wait.

**A14 Arriving while the room is open.** The `asked` notice adds the mark, and one quiet line outside the
board says `asking.asked`, by F11's and F13's rules: it moves nothing, never moves the cursor, never takes the
focus and never swallows a key. Pressing it goes to the clue (`asking.goTo`), on the word's first empty square or
the first of a full one, and offers the way back as F12 does. Its × dismisses the clue (A26) and is called
`asking.dismiss.clue`. How long the line stays is A25. Their phones are left
alone while they are using the room: until 2 minutes after any of their connections came in, or sent anything
but a heartbeat. In a room left open and idle for longer they are told all the same, and on their phones as
well. On the website what the room shows while its tab is looked at is seen (A24), and an ask that comes while
the tab is hidden is in the tab's title. VoiceOver and TalkBack speak `asking.askedClue` at the priority of a flare (F18). A flare and an ask at
one moment take turns on the line; the flare is first, since it is gone sooner.

**A15 Reading them.** An app asks for the room's asks after every `welcome` and replaces what it has with the
answer. An ask whose clue the puzzle does not have shows nothing. An asker with no known name is
`common.someone`.

**A16 Nobody else.** No other screen shows any of this: not another person's, not the asker's, not the room's
TV. It is not in the replay. The reader's own other devices show it, since it is theirs.

**A25 How long the line stays.** Until its reader does something about it.

- **Whole** for as long as nobody touches the room.
- **Shrunk** by the first key or press on the board (A27). The key types and the press lands as if the line were
  not there. Shrunk, it is the faces of A12 with the clue's tag (`solve.clueTag`, "36D"), so
  that it is not taken for the mark of the clue the cursor is on. Its spoken label is `asking.asked`. It
  stands where the line stood or on the clue bar, covers no letter, no clue and no key, and on a phone is a
  finger wide to press and out of the way of a typing thumb.
- **Opened again** by pressing the small one, which moves no cursor. The next key or press on the board shrinks it at once.
- **Several clues** are one small thing: the latest asked about, and how many more (`room.overflow`). When the
  latest goes, the next takes its place, small. A new ask is a whole line of its own again.
- **Gone** with the ask (A13, A26), and once the reader has gone to the clue, by the line or by themselves. Then
  the mark is where the clue is.
- **A call goes first,** as in A14. The line is back when the call has gone, and small for somebody who went on
  solving under the call. So is the way back of A14, which on an iPhone is small at the bar's end from the start.

An ask that was waiting when the room opened has its mark, and no line.

### Clue first

**A27 Nothing stands over the clue once somebody is solving.** The dynamic clue bar is the bar your clue is in: the
clue is its content, and everything else is a guest.

- **A guest waits for no longer than the hands do.** It has the clue's place only until the first press: a letter, a
  square, an arrow, a swipe, a clue in the list, or the guest's own words. The clue can be read at once, and the press
  does what it does as if the guest were not there. Going to a clue is such a press, since whoever goes there goes to
  read it.
- **What can still be answered stays, small.** At the end of the bar, clear of the clue's words: whoever called or
  asked with the clue's tag, the way back, an Undo, why something failed. Words with nothing to press are over.
- **What is over and done with is never a guest,** such as a clue that was dismissed (A26).
- **Whoever cannot see an Undo has no time to press it.** Its time waits while anything stands over it.
- **A guest that has another place takes that.** A call and an ask stand in the room's own bar on Android and over the
  reactions on the website. So do the website's toasts, its vote to check and a lost connection. The last takes
  the reactions' place, since nobody can send one meanwhile. On an iPhone they
  have no place but the clue's.
- **The clue is whole where it fits.** It steps down in type before it is cut, on a phone's website in two lines.

### Dismissing

**A26 Dismiss, with Undo.** Whoever was asked says when they are done with a clue, answered or not.

- **Where.** In the room, the × of the line, which on an iPhone is at the line's start so that a second press never
  lands on the Undo at its end, and a control on the clue's mark in the clue list: both are
  `asking.dismiss.clue` and dismiss the one clue. On home, `asking.dismiss.button` on a room's card dismisses every
  clue that waits in the room, for a room the reader is in and for one they are not.
- **What goes.** Everything the reader was asked about the clue, by everybody, up to the latest ask the app has.
  It goes at once from every place the app shows it: the mark, the line, home, the count, the website's
  message and its tab. One that arrives later is a new ask, and does everything a new ask does. A square that is
  cleared brings back nothing that was dismissed.
- **Undo.** One quiet line says `asking.dismiss.done`, or `asking.dismiss.doneMany` for several clues, with
  `asking.dismiss.undo`, for 8 seconds, and for as long as a pointer or the focus is on it. Undo brings
  everything back as it was. The cursor, the focus and the keys are left alone. In the phone apps the note itself
  says it on home, each with its own Undo. In a room whoever pressed the × wants to read the clue, so the clue can
  be read at once: in the phone apps the line is not there, and Undo alone is small at the end of the clue bar. On the
  website it is a toast over the reactions, where the line stood, so over no clue, no letter and no key.
  VoiceOver and TalkBack say the line, and the small Undo says what it is of.
- **When the server hears.** Once that time is over, or at once when the line is put away, the room is left, or the
  app or the page goes out of sight, since it may not be back. The app sends `POST /games/{id}/asks/dismissed` for
  each clue. In the phone apps leaving the room or home sends nothing early: Undo is where it was for whoever comes
  back in time, and only the app going out of sight ends it. If the server does not hear, the ask is simply still there, and nothing says that anything failed.
- **The other devices** follow at their next read, as with a visit.
- **Put away is not dismissed.** A message on another page, a notification and the line about an Undo can be put
  away: that is about the message. Dismissing is about the ask.

### Being asked, outside the room

**A17 The notification.** On an iPhone Apple shows it as it comes; on Android the app draws it from the data
(PROTOCOL.md section 12h, "On a phone"). Its one button is `asking.mute.mute`. It comes to somebody without the
room open, and to somebody whose open room has been idle for 2 minutes (A14). Swiping it away puts the
notification away and dismisses nothing (A26). It is taken away when its person opens the room, and at the
phone's next read when nothing waits in the room any more, dismissed on another device or not. The app in front shows no banner
for a room that is open, so nobody reading quietly is buzzed over the board. The website sends none: A24 is
what it has instead.

**A18 Pressing it.** The notification, home's card or the website's message (A24). The app sends `POST /games/{id}/asks/join` and opens the room with the cursor on the clue,
on its first empty square, or the first of a full one, in its direction, exactly as if the reader had put it there. The cursor's own
`moveCursor` goes out as usual. Someone who was never in the room is now a solver in it, and nothing asks
whether they are sure.

**A19 Arriving late.** The clue was filled in since: the room opens on the clue all the same, on its first
square, with `asking.arrived.filledIn` once and no mark. One that was filled in when it was asked about is as
the asker left it: the room opens on it, marked, and says nothing more. `ASK_ENDED`: the app stays where it is
and says `asking.ended`. `DENIED`: `common.removedByHost`. A finished room the reader has a seat in opens as a
finished room, with no line.

**A20 Home.** A room with asks waiting says so on its card: `asking.asked` for one clue, with the clue's words
under it, and `asking.home.many` for more. The asker's face stands with the words. The card of a room the
reader is in is that room's card and no second one. A room they are not in has a card for as long as the ask is
listed, with the puzzle's title, its pattern and `asking.home.join`. Pressing either card's line is A18, on the
newest clue. `asking.dismiss.button` on either dismisses everything that waits in the room (A26). `GET /asks` is the one read, asked with home's other reads. Asks come after invitations and before
the rest, and a card that arrives does not move the page under a finger, as section 12d has it for an
invitation.

**A24 Anywhere else on the website.** An ask shows as an invitation does (PROTOCOL.md section 12d, "Where an
invitation shows"; `vectors/crews/placement.json`), from the same reads.

- **On any page but home and a board,** one message stays until it is pressed: the faces, `asking.asked` and the
  clue's own words. Several clues of one room are `asking.home.many`. Its button is A18, `asking.goTo` for a room
  the reader is in and `asking.home.join` for one they are not in. Asks in several rooms are one message that
  leads home (`asking.home.show`). The × puts the message away and dismisses nothing (A26): home keeps the card
  and the count, and its label says so (`asking.home.putAside`).
- **In turn with invitations.** There is one message at a time. The one that is up stays up, and the other
  comes after it; when both are new the invitation is first.
- **Over a board nothing comes.** An ask about another room is in the count on the way home, as an invitation is.
  The cursor, the focus and the keys are left alone.
- **The tab.** While nobody looks at the page and something waits that has not been seen, an invitation or an
  ask, the tab's title is `asking.tab`. It is the page's own again when somebody looks. A hidden tab reads every 2
  minutes for its first hour, and then not until it is looked at (PROTOCOL.md section 12d, "When to ask").
- **Seen once is seen,** in every tab of the browser and after a reload: on home's card, in the open room, or
  by pressing the message or its ×. Seen is not dismissed. Asking again is a new ask. Another browser or device keeps its own account of it.
- **A muted room is quiet,** by its own switch or its crew's, as a phone is for it: no message, no title and no
  place in the count.

### Mute

**A21 One room.** `asking.mute.mute` on the notification, on home's card and in the room's own menu;
`asking.mute.unmute` in its place once the room is muted. On a phone the room's menu has it as a switch of the same
name, on when the room is muted, with `asking.mute.footer`. Muting changes nothing in the room or on home but the switch: every
mark and every line of A11 to A16 stays, and so does home's card. The notification stops, and on the website the
message, the count and the tab's title of A24. Muting dismisses nothing, and dismissing mutes nothing. A muted crew mutes its rooms' asks too, and its switch is the
crew's (`design/crews/ARCHITECTURE.md`); the room's switch then still reads as its own.

**A22 Never told.** Nothing on the asker's side ever differs, before or after somebody has been on the clue or
has dismissed it: no answer, notice, count, limit or timing. An app does not infer: it shows no "may not
see this", for anybody, for any reason.

### Motion

**A23 Reduced motion.** Under reduced motion the menu, the marks and the lines arrive and leave with a cut, or a
fade of 150 ms or less. Nothing here pulses, at any setting.

## What this does not do

- No message to type. The clue is the message.
- No answer, no receipt, no count of who asked whom, no history. A room that has ended keeps none of it.
- No reminder. Asking again is the asker's to do, once a minute at most.
- No cap on how many clues wait for a person.
- No list of what was dismissed. The server keeps nothing of it.
- Nothing about whether a letter is right. "Filled in" is all any of it ever says (INV-6).

## Tests each platform owes

Each platform pins, by A-number, at least: A1 (which clue a held square is about), A2 (a tap and
a flick are unchanged), A3 (the parts left out, and who is in each), A4, A7 (the square sent for a clue that is not current),
A8 (the faces, and the longer life only with them), A9 (one request for one press, and one line), A12 and A13
(join, clear and return, and one that waits to be visited), A14 (no cursor moved and a key typed normally), A18 and A19 (each answer of Join), and
A22 (the asker's screen is the same for every `204`). The wire is the vectors': each platform reads
`vectors/asks/receive.json` and `filled.json`, and a phone its own half of `notification.json`. The website also
pins A24: when the message is up, what is seen, a muted room, and the hidden tab's interval, hour and stop. Each
platform pins A26 (what goes at once, Undo, when the server hears, and one that arrives meanwhile), by the
`dismissed` cases of `vectors/asks/standing.json`, A25 (what shrinks the line, opening it again, and several
clues), and A27 (each press gives the clue back and still does what it does).

## Left to each platform

- The key of A5, chosen by the web client against the shortcut catalog: `@`.
- Where a room's own menu keeps the switch of A21.
