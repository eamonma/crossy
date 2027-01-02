---
status: normative
---

# Crew vectors

What an invitation is, when a crew stops asking, where an invitation shows, what a crew is called,
which crew the people at a finish are, which crews its puzzle can be added to and who may take one out,
which crews can be invited to a puzzle that is being solved, how full a board is,
how a crew's table is drawn, where its solved puzzles lie, and an
invitation as a notification. The law is PROTOCOL.md section 12d; the reasons are in
`design/crews/ARCHITECTURE.md`. Each file was written before the code it pins (CLAUDE.md).

| File                | Pins                                                                                                                               | Readers                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `state.json`        | an invitation's state, whether it holds a chair, what Join does, and what a person's list holds                                    | the API                                                                    |
| `quiet.json`        | who is asked when someone starts a puzzle, when a crew goes quiet, what starts it again                                            | the API                                                                    |
| `placement.json`    | from the list and the place: the band, the toast, the count, the finish                                                            | web, iOS, Android                                                          |
| `names.json`        | what a crew nobody named is called for each person, a person's name as it is said, and an initial                                  | the API, web, iOS, Android                                                 |
| `nearest.json`      | at a finish, which of the reader's crews these people are, or nearly are                                                           | web, iOS, Android                                                          |
| `offered.json`      | at a finish, which of the reader's crews the puzzle can be added to, and who in each was not there                                 | web, iOS, Android                                                          |
| `inviting.json`     | while a puzzle is being solved, which of the reader's crews can be invited to it                                                   | web, iOS, Android                                                          |
| `filled.json`       | how full a board is, as an invitation says it                                                                                      | the API                                                                    |
| `removing.json`     | who may take a puzzle out of a crew                                                                                                | the API                                                                    |
| `table.json`        | the order of chairs, where each is drawn, and who has been in longest                                                              | the API (`order`, `longestIn`), web, iOS, Android (`seats`)                |
| `places.json`       | where a crew's solved puzzles lie, one beside another round the table                                                              | the API                                                                    |
| `stones.json`       | where they lie as stones of their own size: a puzzle's squares are all one size, and a mini is a small stone                       | the API                                                                    |
| `numbers.json`      | the order a crew's solved puzzles are counted in, which is the order they were solved in                                           | the API                                                                    |
| `painting.json`     | a solved puzzle as colours: who placed each square, in what order, and no letter                                                   | the API                                                                    |
| `standing.json`     | which laid puzzle each animal stands on, now and with the table turned back                                                        | web, iOS, Android                                                          |
| `notification.json` | an invitation as a phone's notification: what is sent (`made`, `madeAndroid`), what a phone takes from one (`read`, `readAndroid`) | the session (`made`, `madeAndroid`), iOS (`read`), Android (`readAndroid`) |
| `devices.json`      | which device the bodies of `POST /devices` and `POST /devices/forget` name                                                         | the API, and the session for `register`; Android sends one                 |

`packages/protocol/src/crews/` implements all of them but `read` and `readAndroid`, which are the phones',
and its tests run every case of the rest (`devices.json` is `packages/protocol/src/device.ts`'s). Swift and Kotlin
port `placement.json`, `names.json`, `nearest.json`, `offered.json`, `inviting.json` and `table.json`'s `seats`, each reading the
file by path. The
colour a person wears in a crew's room is `vectors/identity/room-colors.json`, its cases named
"given first".

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never glob it
and need no skip-list entry. A reader fails on a file in this folder that it does not know.

Every `then` is exact: a key it lists must match, and a key absent from it must be absent from the
result, or empty where a shape below says so. A key absent from a `given` is null, or false for a
flag. Every time is ISO 8601 UTC and is compared as a time, never as text.

No case holds a letter, a clue or a room's invite code (INV-6).

## `state.json`

An invitation, in `state`, `chair`, `join` and each row of `list`:

- `kind`: `puzzle`, come and solve this, `wait`, come and wait for a puzzle Slop is making (PROTOCOL.md
  section 12d, "A puzzle being made"), or `crew`, the question whether to join the crew. Every rule
  below that names a puzzle holds for a `wait` too; a `wait` has no game, so it is never solved or
  closed.
- What people did, which is stored: `askedAt`, `asideAt` (the toast's cross, or the card seen),
  `passedAt` (Not now), `joinedAt` (Join), `toldAt` (home has said that it is over), `endedAt` (taken
  back, or they left the crew or were removed from it, or the puzzle was taken out of the crew).
- What is true now, which is read: `in`, they have a seat in the room, for a `wait` are in its
  waiting room, or for a question are in the crew, by any door; `neverMade`, a `wait` whose waiting
  room has no game and no ask running; `barred`, the room's host removed them from the room; `completedAt` and
  `abandonedAt`, the puzzle's; `crewEndedAt`, when the crew's last person left.
- `now`.

**`state`.** The first rule that fits:

1. `joined`: `in`, or `joinedAt` is set.
2. `done`: `endedAt` is set, or `barred`, or `neverMade`. Nothing is stored for `neverMade`, so the
   same facts without it, after another try, are waiting again.
3. The puzzle is solved (`how: "solved"`) or closed (`"closed"`), or the crew has gone
   (`"crewGone"`), the first of the three that is true. Then `done` if `passedAt` or `toldAt` is
   set, or if a puzzle's `how` is `crewGone`, since the question says that; otherwise `ended`.
4. `passedAt` is set. For a puzzle, `passed` with `keptUntil: null`. For a question, `passed` until
   30 days after `passedAt`, which is `keptUntil`, and `done` from that instant.
5. `waiting`, with `toast` true until `asideAt` is set.

**`chair`.** Whether a question holds a chair at the table: until it is answered with Join, is taken
back, or the crew has gone. Not now and the end of its 30 days change nothing here, because the crew
can see chairs and must not learn either.

**`join`.** What pressing Join does, read under the crew's lock. The first rule that fits:

1. `already`: `in`. The same answer as the first time.
2. `denied`: `barred`.
3. `ended` with `how: "withdrawn"`: `endedAt` is set, or `joinedAt` is and they are no longer in.
   Then `ended` with `how: "neverMade"`: `neverMade`.
4. `ended` with the `how` of rule 3 above. No seat is ever made in a room that is over (INV-6).
5. `in`: they come in.

**`list`.** `given.invitations` are all of one person's invitations that could matter: the ones not
finished with, and every question asked in the last 30 days, whatever became of it. Each has `id`,
`crewId` and `askedBy` (null when that account is gone) besides the fields above. `then` is
`waiting`, `passed` and `ended`, as ids, newest `askedAt` first and then by id in ASCII byte order. A
row is listed by its state, unless it is a question that is held back:

- while the same crew has a puzzle, or a `wait`, `waiting` for this person;
- while this person is in a puzzle of the same crew that is neither solved nor closed, or in the
  waiting room of a `wait` that is not `neverMade`;
- when it is `passed`, while the same crew has a puzzle or a `wait` `passed` too;
- for 30 days from an earlier question by the same person that was not answered with Join, from any
  crew, whatever became of that question.

## `quiet.json`

**`ask`.** Someone starts a puzzle for the crew, or invites the crew to one that is being solved. This is each
other person with a chair, and at a puzzle that is being solved those only who have no seat in the room and
were not removed from it by its host. `then.ask`
is whether an invitation is written, `then.goesQuiet` whether the crew goes quiet for them now.
`given.invitations` are this crew's puzzles they were asked to before, in any order, each with
`askedAt`, `joined` (by any door) and `passedAt`. `over`, the puzzle is solved or closed, is there
because it must not matter.

- Someone in the crew has `in: true`, `mutedAt`, `quietAt` and `countingFrom`. Muted or quiet: not
  asked. Otherwise take the invitations asked at or after `countingFrom`, and of those the last
  three. If there are three and all have gone by, they are not asked and the crew goes quiet. An
  invitation has gone by when it was not joined and either was answered with Not now or was asked at
  least 24 hours ago. One with `neverMade`, a puzzle being made that never was, is left out before
  the three are taken: it neither went by nor stops the count. So is a puzzle that was taken out of the
  crew before they had joined it, which reads as the same flag.
- Someone only asked has `in: false`, the question's `askedAt` and `passedAt`, and `held` when the
  question is held back by the last rule of `list` above. They are asked once: not if `passedAt` is
  set, not if `held`, and not if they have had one of the crew's puzzles since the question. A puzzle
  being made is one of those, decided when it was asked for, so it counts even with `neverMade`, and
  so does one that was taken out.

**`after`.** What one act leaves behind. `do` is `goQuiet`, `seen` (home has said so), `join` (any of
the crew's puzzles, by any door), `on` (the switch, or "Keep showing them") or `mute`.
`then.invitations` is what the person's switch says: `muted` before `quiet` before `on`.
`then.notice` is whether home has the quiet still to say.

## `placement.json`

A bare array. One pure function, run on every answer to `GET /invitations`, on every change of place,
and when the page comes to rest at its top or a second passes after a press. Nothing else decides
what shows.

`given.list` is the answer, reduced: `waiting` rows with `id`, `kind` (`wait` is placed as a
`puzzle` is), `crewId`, `askedAt`, `toast`
and `fromGameId`; `passed` and `ended` rows with `id` and `crewId`; `notices` with an `id` the app
gives them (`quiet:{crewId}`, `removed:{crewId}`). `given.lessMotion`: the person asked for less
motion. `given.place` is one of:

- `home`: the page of rooms. `top`, whether it is scrolled to its top; `sincePress`, milliseconds
  since the last press or key, null for none; `undo`, an id the person has just brought back.
- `elsewhere`: any other page inside the app's frame. `covered`, under a sheet or a dialog.
- `board`: a room, before and while it is solved.
- `finish`: a room that is solved. `gameId`, `crewId`, `completedAt`, and `playing` while the titles
  run. `crewId` is the crew the finish offers: the room's own as the game view gives it (null for
  someone not in the crew), or else the near one (`nearest.json`), or null.

`given.shown`, for home only, is what is drawn now, in the form of `then.band.groups` and
`then.notices`. Absent, home is being opened.

`then`, with an absent key empty (null, or an empty list):

- `count`: the number beside home's door. Everything waiting, except the one a finish shows itself.
- `band`: the top of home. `groups`, a crew each, its `cards` with `ended: true` on one that is over.
  `as`: `card` when there is one card in all, `lines` when there are more. `heading`: `waiting` if
  any card waits, else `away`, "While you were away".
- `passed`: the ids under "you said not now", below the rooms.
- `notices`: the ids said at home in the crew's own place.
- `toast`: `{ id }`, one invitation with its own Join, or `{ several, ids }`: `several` is the count,
  and `ids` are what its cross puts aside.
- `card`: the invitation on the finish.
- `arrives`: what enters home now, and whether it `slides`.
- `aside`, `told`: what to tell the server has been seen (`PATCH /invitations/{id}`), once drawn.

**Home.** Opening draws everything: crews in the order of `waiting`, then crews that only have
something in `ended`; in a crew, waiting before ended. After that:

- A new card or notice enters only when the page is at its top and `sincePress` is null or at least
  1,000. Otherwise only the count moves. A card that has not been drawn has not been seen. The card
  named by `undo` always enters.
- What is drawn keeps its place. A crew new to the band goes above the others if it has something
  waiting and below them if not. In a crew already there, a new waiting card goes first and a new
  ended one last.
- A drawn card that is now in `ended` stays where it is with `ended: true`.
- A drawn card with `ended: true` stays until the app takes it out of `shown` (Done) or home is
  opened again, though the list no longer names it.
- Any other drawn card that is no longer in the list goes at once. `passed` always follows the list.
- Less motion changes `slides` and nothing else.

**Elsewhere.** The toast is for waiting rows with `toast` true: one is its own, more are one toast
that leads home. Never while `covered`.

**A board** has the count alone.

**A finish** shows one waiting card, and not while `playing`: the first puzzle or `wait`, or else the
first question, that belongs to this finish. One belongs when its `fromGameId` is this room, or when it
is a puzzle or a `wait` from the crew `crewId` names asked at or after `completedAt`. The count leaves that one out, titles
playing or not.

## `names.json`

**`crew`.** `given.people` are the crew's people as the server sends them, asked ones included;
`given.you` is the reader, null for someone looking in. A crew somebody named is `then.name`, as
typed. Otherwise `then.names` are the others' names in the order given, without `you`, each as
`whole` below says it: all of them up to five, else the first four with the rest in `more`, so `more`
is never 1. Two people of one name are both said by it.
A person with no name is null, which the app reads "Someone". No names at all is a crew of one, for
which the app has its own words.

**`whole`.** A display name as every screen and notification says it: whole, without white space at its
ends and with one space for each run inside, as a name somebody types is stored. White space is the
scalars of `COLLAPSIBLE_WHITESPACE` in `packages/protocol/src/display-name.ts`. Null for none. No
casing and no folding (INV-1). Nothing cuts a name at a space. Where a name has too little room it wraps,
or ends in an ellipsis by width, which is the layout's to do. The one exception is the back of a solved puzzle
(`vectors/long-player/names.json`).

**`initial`.** The letter on a person's face: the first character of `whole`, a character being an
extended grapheme cluster, with its ASCII letters made capitals and any other left as it is (INV-1).
Empty for a name of nothing. Someone with no name has the initial of the word the app reads for them.

## `nearest.json`

At a finish, the reader's crew that the people who solved the puzzle are, or nearly are.

- `given.you` is the reader. `given.people` is everyone with a seat in the room, each with a `role`.
  A guest's seat is always a `spectator`'s.
- `given.crews` are the crews the reader is in, most recently played first, as `GET /crews` sends
  them. `asked` is somebody who has not answered.
- `given.roomCrewId` is the room's own crew as the game view gives it, null for someone not in it.

The people who solved are those who are not spectators. For each crew, `extra` is who solved and has
no chair in it, asked or in, in the room's order; `missing` is who is in it, not only asked, and did
not solve, in the crew's order; both together are its differences.

1. The room's own crew, whatever its differences, and even if the reader solved alone.
2. Nothing, when the reader only watched, or nobody else solved.
3. Of the crews where everyone who solved has a chair, however many are missing, the one with the
   fewest differences, and of equals the first in the list.
4. Of the crews where more of those who solved have a chair than there are differences, the same.
5. Nothing.

`then` is null, or `crewId`, `missing`, `extra` and `fits`: whether the crew's chairs, asked ones
included, and `extra` are twelve at most. An app offers to add `extra` only when it fits.

## `offered.json`

**`offered`.** `given` is that of `nearest.json`, and `people` may have `late: true`: they took their
seat after the puzzle was solved. `then` is every crew the puzzle can be added to, in order, each with
`missing`, the people in it who were not there and will see who filled which square, in the crew's order.

- Nothing when `roomCrewId` is set, and nothing when the reader did not solve. A spectator did not
  solve, nor did somebody `late`.
- A crew is in when at least two of those who solved are in it. Somebody only asked into it is not in it.
- The fewest differences first: the people in the crew who are missing, and those who solved with no
  chair in the crew. Somebody only asked is neither. Between equals the order given stands.

## `inviting.json`

**`inviting`.** `given` is that of `nearest.json`, for a room whose puzzle is being solved. `then` is the ids of
the crews that can be invited to it, in the order given.

- Nothing when `roomCrewId` is set, and nothing when the reader has no seat in the room. A spectator has one.
- A crew is in when the room's host is in it, not only asked. A room whose host has gone has nobody to ask by.
- And when somebody with a chair in it, asked or in, has no seat in the room. A spectator has one.

An app whose reader is not in the room's own crew has `roomCrewId` null and cannot tell. The server can, and says
so when the button is pressed.

## `filled.json`

**`filled`.** `filled` of the board's `squares` hold something, right or wrong, pencilled or not; `squares` leaves
the black ones out. `then` is the part that is nearest, or null where there is too little to say. In whole
numbers, with `n = 48 * filled` and `s = squares`, the last of these that is true: `quarter` when `n >= 9s`,
`third` when `n >= 14s`, `half` when `n >= 20s`, `twoThirds` when `n >= 28s`, `threeQuarters` when `n >= 34s`,
`nearly` when `n >= 42s`. Null when none is, or when `s` is 0. A full board that is not solved is `nearly`: that it
is full and not solved would say that a letter is wrong.

## `removing.json`

**`mayRemove`.** `you` is who asks, `crew` the people in the crew, those only asked left out,
`startedBy` whoever started the room, `withCrew` whether the crew started it, or was invited to it while it was
being solved, `solved` who had a seat
other than a spectator's when it was completed, empty before that. `then` is true for somebody in the
crew who started a puzzle the crew started, or who solved one that was added.

## `table.json`

**`order`.** The order the server sends `people` in. A chair is set when its person is asked
(`askedAt`), or comes in without being asked (`joinedAt` alone), and answering does not move it.
Earliest first; at the same instant, someone who came in unasked goes first, then by id in ASCII byte
order.

**`seats`.** `given.people` in that order, and `given.you`. `then.seats` goes round from the foot:
`angle` is in degrees clockwise from the top of the table seen from above, so 180 is the foot, 270 is
your left and 0 is the head. For `n` chairs they stand `360 / n` apart. `you` is at the foot; someone
in `you` who is not among the people has a chair kept, set after the last; with nobody the first
person is at the foot. Compare angles to within 0.001.

**`longestIn`.** Who can remove people: the earliest `joinedAt`, then by id in ASCII byte order.
Someone only asked is not in. `then` is null when nobody is.

## `places.json`

Where a crew's solved puzzles lie. The crew's table has the square `x: 0, y: 0`; `x` grows to the right and
`y` toward the reader, and each puzzle has one whole square. The API works a place out once, when the
puzzle is laid, and keeps it, so only the API reads this file and a change to the rule moves nothing that
already lies.

**`next`.** `given.laid` are the squares taken, in any order; `then` is the square for the next puzzle.

1. With none laid, `x: 0, y: 1`, the foot of the table.
2. Otherwise the free squares beside a taken one or beside the table (left, right, above, below), never the
   table's own. Of those, the one with the lowest score, then the lowest `y`, then the lowest `x`.

The score is in thousandths of a square and in whole numbers throughout. `h(text)` is FNV-1a, 32 bits, over
the ASCII of the text, and `crewId` is in small letters. `skewX = h(crewId + ":x") mod 501 - 250`, and
`skewY` the same with `":y"`. The score of a square is the whole part of the square root of
`(1000x - skewX)^2 + (1000y - skewY)^2`, plus `h(crewId + ":" + x + "," + y) mod 950`, with `x` and `y`
written in decimal. So the nearest come first, each crew has an outline of its own, and the edge is ragged.

**`run`.** `then` is the first `given.count` places of a crew, in the order they are laid.

## `stones.json`

Where the same puzzles lie when each is as large as it is: a square of a crossword is one unit, the same for
every puzzle. `x` grows to the right and `y` toward the reader. The middle of the table's own square is
`0, 0`, and the table keeps every square whose `x^2 + y^2` is at most 121. A stone is `cols` by `rows` squares
and its place is its top left one. Between two stones is at least one empty square, where the joint is drawn.
Only the API works places out, and keeps them, so only the API reads this file.

**`next`.** `given.laid` are the stones there are, in any order; `then` is the place of the next, which is
`given.cols` by `given.rows`.

1. With none laid, `x` is `-floor(cols / 2)` and `y` is 12, the foot of the table.
2. Otherwise every place where the stone covers no square of the table, no square of another stone and none
   beside one, corners included, and touches something. Of those, the one with the lowest score, then the
   lowest `y`, then the lowest `x`.

**Looking out.** From each square along each of the stone's four sides, look straight out from that side, one
square after another and six at most, and stop at the first that is taken. A square of another stone two away
touches: that is one empty square between. One further away than that wastes the squares it leaves past the
joint, one for three away up to four for six. A square of the table four away or nearer touches. `touch` and
`waste` are the sums over all four sides, and a stone touches something when `touch` is not 0.

**The score** is in hundredths of a square and in whole numbers throughout: `floor` rounds down, `trunc` toward
nought, and `root` is the whole part of a square root. `h` is that of `places.json`, and `crewId` is in small
letters. `cx = 2x + cols - 1` and `cy = 2y + rows - 1` are twice the stone's middle, `area = cols * rows` and
`around = 2 * (cols + rows)`. It is the sum of:

- `root(1250 * (2 * cx^2 + cy^2))`: how far off it is. Up and down counts for less, so a floor is taller than
  it is wide.
- less `floor(900 * touch / around)`: it lies close against the others.
- `floor(800 * waste / around)`: it leaves no slivers that nothing will fill.
- less 150 when its left or its right side is in line with that of a stone beside it, and less 150 again for
  its top or its bottom. A stone is beside it when each reaches the other with at most one empty square
  between, corners included.
- `root(bx^2 + by^2)`, where `bx = trunc(60 * sum(area * cx) / A)` and `by` the same with `cy`, over every stone
  laid and this one, and `A` is the area of them all and the table's 377: the floor keeps its balance.
- `h(crewId + ":" + x + "," + y) mod 100`, with `x` and `y` written in decimal: two crews with the same sizes
  do not lie alike.

**`run`.** `given.sizes` are `[cols, rows]` in the order they are laid, and `then` is `[x, y]` for each. The
first few of a run are where they are whatever comes after them.

**`solved`.** A crew's whole floor. `given.joined` are its solved puzzles in the order they joined the crew, which
must not matter, and `given.out` the ids of those taken out of it since. `then` is `[gameId, x, y]` for each that is
left, `number` 1 first: they lie as a `run` of their sizes in the order of `numbers.json`. It comes to the same however
often somebody looked in between. So one solved before others has each of those laid again after it, one taken out lets
the later ones close up, and with puzzles of one size another puzzle then lies in the very place one had.

## `numbers.json`

The order a crew's laid puzzles are counted in, from 1. `given` is each with its `gameId` and `completedAt`, in
the order they joined, which must not matter; `then` is their ids, `number` 1 first. The earliest
`completedAt` first, and at the same instant by id in ASCII byte order.

## `painting.json`

A solved puzzle as colours (INV-6: numbers for people, and no letter). `given.squares` is how many squares
the grid has, black ones included; `given.placed` who first placed the right answer in each, in the order it
happened, which is `sequence` and `owners` of `GET /games/{id}/analysis`; `given.slots` the colour each person
wore in that room; `given.crew` who has a chair in the crew now.

- `people` are those who placed a square, in the order of their first one. `userId` is null for someone with
  no chair in the crew, who is still their own entry. `slot` is what they wore then, or null when nothing
  says.
- `squares` has one entry for each square, row by row: an index into `people`, or null for a black square
  and for one nobody is known to have placed.
- `order` is the squares in the order they were placed.

## `standing.json`

The animals among a crew's laid puzzles. `given.leads` is each puzzle's `lead.kind`, or null, in the order
of `numbers.json`, so the first is `number` 1; `given.shown` is how many of them are shown, all of them unless the table
is turned back. `then` is a `number` for each kind that has an animal there.

There is one of each kind, on the last shown puzzle whose lead is that kind. A kind no shown puzzle leads
with is not there. An app that has no animal for a kind leaves it out, and nothing else changes.

## `notification.json`

**`made`.** `given` is one invitation with the words the API chose for it; `body` is null where there is
no second line. `then.payload` is what is sent, whole: a field that is not listed is not there.
`collapseId` is the invitation's id, so one invitation is one notification on a phone however often it
is sent. `expiresAt` is when it is no longer worth delivering: four hours after `askedAt` for a puzzle or
a `wait`, a day for a question. A `wait` has `waitingRoomId` in its `given` (absent is null) and its
payload, no `gameId`, and the category `WAIT_INVITATION`; the others have `INVITATION`.

**`read`.** What a phone takes from a notification that arrives, `gameId` null for a question and a
`wait`. A `wait`'s `then` has `waitingRoomId` too, and is null without one. `then` is null for one that
is not an invitation it can answer, which opens the app and nothing more.

**`madeAndroid`.** The same invitations, for an Android phone. `then.data` is the message's `data`, whole
and all text: a key that is not listed is not there. `expiresAt` is `made`'s; the sender turns it into a
time to live.

**`readAndroid`.** What the app takes from a message's `data`. `then` is null for one that shows nothing.
`body` is null where there is no second line, `gameId` as in `read`.

## `devices.json`

**`register`.** `input` is the body of `POST /devices`. `then` is the phone or browser as the server keeps it,
or null for a body that is `400 VALIDATION`. With no `platform` key it is an iPhone, whose body is as it was
before there was another kind. With `web` it is a browser, whose `token` is an address the server will call:
the cases are each way past the four makers' hosts that has been thought of. A server that has browsers off
refuses every one of those.

**`forget`.** `input` is the body of `POST /devices/forget`, `then` its token or null. A token of any kind is
taken, since the body does not say which: a phone's, or a browser's address, which may be longer.
