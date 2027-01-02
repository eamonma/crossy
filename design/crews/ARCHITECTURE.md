---
status: normative
---

# Crews: data, invitations and the link

A crew is people who keep solving together. This document says what is stored, who writes it, what an
invitation is and why each choice was made. The routes, bodies, errors and limits are PROTOCOL.md
section 12d and are not restated. The rules that more than one reader needs are `vectors/crews/`, which
outrank both. The decision records are DESIGN.md D37, D46 and D47.

## The shape

A crew is a row with up to twelve chairs and one secret link. Anyone in the crew starts a puzzle for
everyone. That is an ordinary room, marked as the crew's, and starting one writes an invitation for
each of the others. Home, the toast and the count all read the same list of invitations. An app asks
for that list while a person is looking at the app, and never otherwise. Answering Join puts the person
in the room by the code an invite link runs, with one difference that matters: **an invitation stops
working the moment the puzzle is solved**, because a finished board is the answer.

Three choices cost most to get wrong:

1. An invitation admits a person only while the puzzle is being solved, and never carries the room's
   invite code (section 4).
2. The crew's link is `crossy.party/crew/{token}` and not on `crossy.ing`, because every iPhone build
   already installed claims all of `crossy.ing` but `/tv/*` (section 2).
3. Invitations are one list, and whether one is waiting, solved or joined is worked out when read,
   not stored (section 3).

Words used here. A **question** is an invitation to the crew itself. A **chair** is a person in the
crew, or a question that nobody has answered with Join. The **maker** made the crew. The **finish** is
a room's screen once its puzzle is solved.

## 1. Data

**Eight tables and two nullable columns on `games`, all written by the API alone** (INV-7).

| Table              | Key                             | Holds                                                                                                                                                                                                               |
| ------------------ | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crews`            | `crew_id`                       | `name` (null when nobody named the crew), `created_by`, `created_at`, `ended_at`                                                                                                                                    |
| `crew_members`     | `(crew_id, user_id)`            | `joined_at`, `slot` (0 to 11, the person's colour in this crew), `muted_at`, `quiet_at`, `quiet_told_at`, `counting_from`                                                                                           |
| `crew_times`       | `(crew_id, user_id, joined_at)` | `left_at`: a time somebody was in the crew, once it is over. The API can write one and not read its dates (DESIGN.md D43)                                                                                           |
| `crew_links`       | `token`                         | `crew_id`, `created_by`, `created_at`, `replaced_at`                                                                                                                                                                |
| `crew_removals`    | `(crew_id, user_id)`            | `removed_by`, `removed_at`, `told_at`                                                                                                                                                                               |
| `crew_invitations` | `invitation_id`                 | `crew_id`, `game_id` (null for a question), `user_id`, `asked_by`, `from_game_id`, `slot` (a question's), `asked_at`, `aside_at`, `passed_at`, `joined_at`, `ended_at` (taken back, left or removed), `told_at`     |
| `crew_waits`       | `invitation_id`                 | An invitation while its puzzle is being made: `crew_id`, `room_id` (the waiting room, null once it is deleted), `user_id`, `asked_by`, `from_game_id`, `asked_at`, `aside_at`, `passed_at`, `joined_at`, `ended_at` |
| `crew_tiles`       | `game_id`                       | A solved puzzle where it lies round the table, and as colours: `crew_id`, `number`, `x`, `y`, `stone_x`, `stone_y`, `people`, `squares`, `placed`                                                                   |

On `games`: `crew_id`, null for a room of no crew, and `crew_slots`, a small JSON map of user id to
slot, copied from the crew's chairs when the game starts (section 6), and empty where the crew was invited
midway (section 12).

Rules the database holds:

- `crew_members`: unique `(crew_id, slot)`, so two people in one crew never share a colour; an index on
  `user_id`, for "my crews".
- `crew_links`: one live link for each crew, a partial unique index on `crew_id` where `replaced_at` is
  null. `share_tokens` keeps one live link for each game the same way. `token` matches
  `^[A-Za-z0-9_-]{22}$`.
- `crew_invitations`: unique `(game_id, user_id)` where `game_id` is set, so one puzzle asks one person
  once. Unique `(crew_id, user_id)` where `game_id`, `joined_at` and `ended_at` are all null, so a crew
  has one open question to a person. An index on `user_id` where `joined_at`, `ended_at` and `told_at`
  are null, for the list every open app reads, and one on `(user_id, asked_at)` where `game_id` is null,
  for the rule about asking again.
- `crew_invitations` again: UPDATE is granted on what a person does, on a question's `slot`, and on `crew_id`,
  `asked_by`, `asked_at` and `from_game_id`, for an invitation given to the crew that is invited next (section
  12). Never on whose it is or to which puzzle.
- `crew_waits`: unique `(room_id, user_id)`, so one waiting room asks one person once.
- `crew_tiles`: unique `(crew_id, number)`, `(crew_id, x, y)` and `(crew_id, stone_x, stone_y)`, and never the
  table's own place. UPDATE is granted on `number`, `stone_x` and `stone_y` alone, which the API writes again
  when a puzzle solved earlier joins or is taken out (section 10). The rest of a tile is written once,
  and the row goes when the puzzle is taken out of the crew (section 11).
- `games`: an index on `(crew_id, created_at)` where `crew_id` is set, for "Puzzles together".
- `slot` is between 0 and 11.

Every `user_id` is `ON DELETE NO ACTION`, like all the others, because accounts are tombstoned and never
deleted (DESIGN.md section 8). Everything under a crew cascades from the crew.
`crew_invitations.game_id` cascades from the game. `games.crew_id` is set null: a room outlives its
crew, and so does a waiting room (`slop_rooms.crew_id`). `crew_waits.room_id` is set null too: a puzzle
that was never made stays known as that after its waiting room is deleted.

`crossy_api` gets what each table needs. `crossy_session` and `authenticated` get nothing on the seven,
as with the Studio's tables, because `crew_links` holds a secret in plain text. Row level security is on
with no policies. The session already reads `games` whole, so the two new columns need no grant.

**Every change to a crew locks its `crews` row first** (`select ... for update`), inside one
transaction. That is the whole answer to races on the twelfth chair, on removal and on starting a game.
Whatever touches several crews at once, as deleting an account does, locks them in order of id. What
holds more than a crew takes a game first, then the crew, then a waiting room, then Slop's lock on asking,
then a person.

**A slot is chosen when a chair is set,** over the crew's other chairs, questions included: the last
colour the person chose if it is free there, else D28's rule (`slotOnJoining`). It changes when they
choose another in one of the crew's games, with their seat there and in one transaction (DESIGN.md D40,
`games/colours.ts`): the chair of a person in the crew, or the one a question holds. With twelve
chairs and twelve slots there is always a free one. A crew made from a room starts from the slots that
room gave these people, so nobody changes colour between the board and the table.

**The person who can remove people is worked out, not stored:** the earliest `joined_at`, ties by user
id. The maker has always been in longest, so "the maker, and then whoever has been in longest" is one
rule, with no column and no handover to forget. A maker who leaves and comes back by the link is the
newest person. `created_by` stays, for the words "Made the crew".

### What survives

| What happens             | Result                                                                                                                                                                                                                           |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone leaves           | Their row goes, and when they were in the crew is written to `crew_times`, which nobody is told. Their rooms and letters stay. Their open invitations from this crew get `ended_at` and say nothing. The link lets them back in. |
| Someone is removed       | The same, and a row in `crew_removals`. They are told once, at home. The link does not let them back in.                                                                                                                         |
| A question is taken back | Its `ended_at` is set, and so is that of the one puzzle that went with it. The chair is free. The link still works for that person.                                                                                              |
| An account is deleted    | The same as leaving, for every crew, inside the deletion's own transaction, and their rows in `crew_times` go. Questions they asked stay open with nobody's name on them.                                                        |
| The last person leaves   | `ended_at` is set on the crew and the link stops. Its rows in `crew_times` go at once. Open questions say so once. An hourly job deletes the crew after 30 days.                                                                 |
| A crew is deleted        | Its rooms stay, with no crew.                                                                                                                                                                                                    |
| A puzzle is taken out    | Its room stays, with no crew, and with everyone who came in. Its tile goes, and its open invitations get `ended_at` and say nothing.                                                                                             |
| A room is deleted        | No route deletes one. If one ever does, its invitations go with it.                                                                                                                                                              |

Account deletion takes a list of clean-up functions (`apps/api/src/identity/deletion.ts`, composed in
`apps/api/src/app.ts`), and crews adds one. The Studio's hourly job (`apps/api/src/studio/upkeep.ts`) is
the pattern for the other. The same job sets `told_at` on invitations that have nothing left to say,
such as one passed and then solved, so the list's index holds only what may still be listed.

## 2. The link

**A new kind of link, on the web app's own address.** Not a room's eight-character code on
`crossy.ing`, for three reasons:

- **Installed iPhones would swallow the link.** `crossy.ing` tells iPhones that the app opens every path
  but `/tv/*` (`apps/api/src/invite-host/routes.ts`), and that answer cannot differ by app version. A
  build that does not know crews would open on the link and do nothing with it. `crossy.party` claims
  only `/game/*`, `/g/*` and `/auth/confirm*`
  (`apps/web/public/.well-known/apple-app-site-association`), so a crew link there opens the browser,
  where the page works. The page can offer `crossy://crew/{token}` to builds that read it. Adding
  `/crew/*` to the association file is right only once builds that do not are gone.
- **A code is for one evening's room, read aloud.** A crew's link lives in a chat for years and opens a
  list of names to someone signed out. Nobody types one, so nothing is lost by making it long: 128
  random bits.
- **A box that takes two kinds of code** would have to say which one it took.

**A new link** is one transaction: mark the live row replaced, insert another. The old row is kept, so
the page can say "This link has been replaced". Telling that from "no such link" gives nothing away:
only someone who held the old one can ask about it.

**Removed people** are refused when they press Join, after sign-in, against `crew_removals`. This is a
room's denylist again. Somebody can come back on another account; a new link is the answer to that.

**What each reader sees:**

| Who                            | Sees                                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| A chat app drawing a preview   | A fixed picture and fixed words. No crew name, no names, no count.                                                   |
| Someone signed out, or a guest | First names and colours of the people in it, the crew's name if somebody gave it one, whether there is a free chair. |
| Someone signed in              | The same, with Join. For someone already in, Join opens the crew.                                                    |

- People who have only been asked are not on that page. They have not said that they are part of this,
  and the page is public to whoever holds the link.
- No picture addresses before sign-in: `avatarUrl` can be a Gravatar address, which is made from a
  person's email. The page draws initials.
- The preview needs its own page head. `crossy.party` is a static site with one `index.html`, so every
  path previews alike unless the web server is given a second file for `/crew/`.
- The page is `noindex` and `no-referrer`, and its token never reaches analytics (ANALYTICS.md,
  "Crews").

## 3. Invitations

**One list for every kind.** "Join this crew" and "this crew started a puzzle" have the same person, the
same answers and the same place on screen. Two lists would be merged on three platforms. Both are rows of
`crew_invitations`, and the kind is whether `game_id` is set.

**An invitation to a puzzle being made waits in a table of its own.** It has no game, and API code from
before it reads a row with no game as the question whether to join the crew. During a deploy that code runs
beside the new, and its Join would put someone in the crew who was asked to a puzzle. When the puzzle lands
the row leaves `crew_waits` for `crew_invitations` with the same id and every mark, in the transaction that
makes the game. `invitation-rows.ts` makes one list of the two, and no reader outside it knows there are
two. A row only ever goes that way, so whoever reads both without a lock reads `crew_waits` first.

**A puzzle being made is a third kind, not a puzzle with no game.** Slop's crew is asked when the
puzzle is asked for, so the invitation exists before there is a game. An installed iPhone reads a row of
`GET /invitations` with a kind it does not know as nothing and drops it alone
(`CrewInvitationsList.swift`), and reads a notification of such a kind as no invitation, so pressing it
opens the app. A `puzzle` with a null `game` would instead fail that build's reader where it expects a
room. The kind turns to `puzzle`, with the same id, when the game is made: from then on those builds see
it, and their Join works. The notification has a category of its own, `WAIT_INVITATION`, for the same
reason: a build that does not know it shows the words with no buttons. A try that ends with no puzzle
stores nothing on the invitation. Whether its waiting room has a game or an ask running is read, like a
solve, so another try in the same room brings the same invitations back without a second write or a
second notification.

**What is stored is only what a person did. The rest is read.** The API is not told when a puzzle is
solved: the session writes `completed_at` in its own table, and the API may read it. So "solved" is a
join at read time and not a stored state that could disagree. The same goes for coming in by another
door, for the room's denylist, and for the crew having gone. The states, in the order they are tried,
are in PROTOCOL.md section 12d and `vectors/crews/state.json`.

What writes what:

| Press or event                                       | Writes                                                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Join                                                 | `joined_at`, and the seat or the chair, in one transaction; clears `passed_at`             |
| Into the crew by its link, with a question open      | `joined_at` on that question too, so that leaving later does not ask it again              |
| Not now                                              | `passed_at`; on a puzzle, also on this crew's open question to that person                 |
| Undo, or Join on the puzzle they had said not now to | clears `passed_at`, on the question too                                                    |
| The toast's cross, or the card seen                  | `aside_at`, for every device, so one put aside on the laptop does not come up on the phone |
| Home shows that something is over                    | `told_at`. The card stays on that screen until Done, or until they leave home              |
| Taken back, left, removed, the puzzle taken out      | `ended_at`                                                                                 |
| The puzzle lands                                     | the row, in `crew_invitations`, with its id and its marks; it leaves `crew_waits`          |

**One start, one card.** "Next puzzle, same people" both makes a crew and starts a puzzle, so each
person would get two invitations for one press. The question is held back while the crew's puzzle waits
for that person: they see "Maya started Second Breakfast". Joining it joins the puzzle and not the
crew, since one press should not be two answers. The question goes on being held while they solve, or a
count would light up over the board the moment they came in, and stands at the finish. Not now to the
puzzle is Not now to both.

A person who has been asked into a crew and has not answered gets one of its puzzles, not every puzzle.
One who said Not now to the crew gets none.

**Going quiet.** When someone starts a puzzle, each person's last three invitations from the crew are
looked at. If all three went by without them, no fourth is written and home says once that the crew has
gone quiet. An invitation has gone by when they said Not now, or a day has passed. A puzzle that was
solved in five minutes has not gone by in five minutes, because three short ones in an evening must not
silence someone who was asleep. Joining any of the crew's puzzles starts invitations again. Every way
into a room goes through `seatJoiner` (`apps/api/src/games/seat.ts`), and every caller of it through
`apps/api/src/crews/rooms.ts`, which is where this belongs.
`counting_from` marks where counting restarts, and is `joined_at` to begin with.

**A chair says nothing about an answer.** The crew sees its chairs. If a question gave up its chair 30
days after Not now, the chair would go exactly 30 days after the press, while one nobody had looked at
stayed, and the crew could read off who had declined and when. So the 30 days are for the person alone:
the question leaves their home, and the chair stays until they join or it is taken back.

**Asked again.** A crew asks a person once. A new crew could ask again, so a question not answered with
Join holds back the same person's next one, from any crew, for 30 days, along with the puzzle that would
have come with it. The question is still written, so the person asking sees the chair as asked; it is
only not listed. If the first is answered with Join, or the 30 days pass, the second shows.

**Two crews, one game.** A game belongs to one crew at a time (section 11). To bring other people, send the room's own link. A
game with two crews has no good answer to whose table is drawn and whose page keeps the puzzle.

**Two people keep the same table at once.** Maya and Theo both press at the finish. The first makes the
crew and marks the finished room as the crew's. The second gets `409 CREW_KEPT`, and Theo's screen shows
Maya's question. If Maya left Theo out, he is not told that: his own crew is made, and the room stays
Maya's. What stops the second press is the question Theo has open from that finish, and not that the
room has a crew: people in a crew who solved with somebody new may want another crew, and the room they
are in is their old crew's.

**Nearly the same people.** Maya and Theo are a crew, and solve one with Oskar. Making a crew matches
only exactly the same people, so that alone would leave two crews where there is one with somebody
new. A finish therefore offers the near crew first (`nearestCrew`, `vectors/crews/nearest.json`), with
Oskar to add. Before that it offers the puzzle to every crew that two of them are in (section 11).
People who all sit in one crew are offered that crew, two of twelve as well: a crew of the two would be a
second beside the one they share, so it is the last choice. With somebody new among them, more people in
common than differences is the line: two friends and somebody new are
still that crew, and the reader with two strangers from a crew of ten are not. It is worked out in the
app, from the reader's own crews, so nothing new is sent to anyone: Oskar, who came in by the room's
link, still sees no crew until he is asked.

**Adding is asking.** `POST /crews/{id}/people` writes the question that making a crew writes, for the
same people and no others: those in one finished room together. It locks the room and then the crew, so
two people adding Oskar write one question, and two people after the last chair get one between them.
Somebody the crew removed is left out as a guest is, without a reason, since that they were removed is
for them and whoever did it. `askedBy` is not on the wire for the same reason: each person is told whom
they asked themselves, which is what taking a question back needs.

### Races

| Race                                                       | What happens                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Join as the puzzle finishes                                | The session writes completion before telling anyone (INV-3). If the join reads "not finished" the person is in, and that is right: they answered while the invitation was good. If it reads "finished" they get `409 INVITATION_ENDED` and the card says how the puzzle ended. A join in the same instant may count as present at the finish, as with a code today. |
| Join as the person is removed                              | Both take the crew's lock. Join first: they are in the room, then out of the crew, and the room stays theirs. Removal first: `409`, `withdrawn`.                                                                                                                                                                                                                    |
| Join pressed twice, or on two devices                      | The second finds them already in and answers the same.                                                                                                                                                                                                                                                                                                              |
| Join as the last person leaves                             | The lock again. Either they are in and the crew lives, or the crew has gone and the card says so.                                                                                                                                                                                                                                                                   |
| The room's host removed them from the room                 | `DENIED`, as with a code, and the invitation is no longer listed.                                                                                                                                                                                                                                                                                                   |
| Not now just after the solve                               | The press stands, and nothing more is said.                                                                                                                                                                                                                                                                                                                         |
| Join as Slop's puzzle lands                                | Both take the crew's lock and then the waiting room's. Join first: they are among the people seated. The landing first: the same invitation is a puzzle's, and gives them a seat.                                                                                                                                                                                   |
| Removal as Slop's puzzle lands                             | The crew's lock again. Either way the invitation has `ended_at`, and Join answers `withdrawn`.                                                                                                                                                                                                                                                                      |
| An API from before this lands a crew's puzzle              | It makes a game of no crew. The next sweep, within 5 seconds, gives the game to the crew and moves the invitations. Until then they are not listed.                                                                                                                                                                                                                 |
| Two people add a puzzle to two crews                       | Both take the room's lock. The first has it. The second is told which crew has it if they are in that one, and otherwise only that it was not added.                                                                                                                                                                                                                |
| Added as it is taken out                                   | The room's lock again. Out first: it is added. Added first: the crew that had it still did, so nothing was added, and then it is out.                                                                                                                                                                                                                               |
| Taken out as somebody joins it                             | The crew's lock. The join first: they keep their seat. Out first: their invitation is `withdrawn`, or from the crew's page there is no such puzzle.                                                                                                                                                                                                                 |
| Taken out as the crew ends                                 | The crew's lock. Either it is out, or there is no such crew and the room can be added to another, since one that has ended holds nothing.                                                                                                                                                                                                                           |
| Taken out twice, or an Undo that comes late                | `204`. The request names the crew, so a puzzle that is in another one by then stays there.                                                                                                                                                                                                                                                                          |
| A crew invited midway as somebody comes by the room's link | The room's lock. Whichever is first, they have a seat and nothing left to answer.                                                                                                                                                                                                                                                                                   |
| Two people invite two crews                                | The room's lock. The first has it. The second is told which crew has it if they are in that one, and otherwise only that theirs was not invited.                                                                                                                                                                                                                    |
| A crew invited as the puzzle finishes                      | Read under the lock, as a join is. "Not finished" is a start in time, and those asked read that it was solved; "finished" is `GAME_ENDED`, and the finish offers to add the puzzle.                                                                                                                                                                                 |
| Start pressed twice                                        | The same person, crew and puzzle within a minute returns the first game.                                                                                                                                                                                                                                                                                            |

A new game tries another invite code when one is already in use (`addGameWithHost`,
`apps/api/src/games/create.ts`). A start for a crew writes rows with unique rules of their own in that
transaction, so the insert names the one constraint it forgives.

## 4. Coming in from an invitation

**Its own route, which runs today's join underneath and refuses once the puzzle is over.** This is the
part to get right, because of what the code already does:

- Joining by code does not look at whether the game is finished. Someone who follows an old link into a
  solved room becomes a member.
- A member who connects gets the whole board. The handshake asks whether they are a member and not
  whether the game is over, and every letter is in `cells` (PROTOCOL.md sections 2 and 4).
- A finished board is the solution (`design/post-game/ENDGAME.md` section 7.4).

For a code, that is a choice someone made: they were sent the link, and they opened it. An invitation is
not. The server would be offering someone who missed the solve a button that shows them every answer, on
their home screen, to a puzzle they may still want to do. What such a person may see is the table in
PROTOCOL.md section 12d. No membership is ever made for them, and every route behind a membership
already refuses a person without one: the game view, the analysis, the play log, the picks and the
socket. Nothing new needs guarding, as long as nothing makes the membership.

`POST /invitations/{id}/join` is one transaction under the crew's lock: `joinOutcome` over what is true
then, and `seatJoiner`, unchanged but for taking a transaction, which checks the denylist, seats a full
account as a solver and never moves someone already in. `POST /crews/{id}/games/{gameId}/join` is the
same for someone in the crew with no invitation: muted, quiet, or new to the crew since the puzzle
started. The crew's page shows them the puzzle, so its Join must work.

A room has no limit on people and gets none. Leaving a crew takes nobody out of a room. Guests are not
in crews, because a crew needs to know who it is asking and a guest is one device.

## 5. Reaching people

**Ask every 30 seconds while the person is looking, and at once when they come back.** One request for
home, the toast and the count, on every platform. Nothing runs in the background. An iPhone can also be
sent a notification, for the person who is not looking; the end of this section is about that.

| Choice                                  | How late                  | Costs                                                                                                                                                   |
| --------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ask every 30 s while visible**        | 15 s on average           | One small route. The Studio's timer on the web (`apps/web/src/net/moments.ts`), and a timer on each phone.                                              |
| A stream from the API                   | About a second            | A connection held for each open app, on a service that holds none. Three clients to write, since a browser's `EventSource` cannot send a sign-in token. |
| A second socket on the session          | About a second            | The same, and a second meaning for a service that knows only rooms.                                                                                     |
| A message on the room's socket          | About a second, in a room | A protocol change, and home still needs one of the others.                                                                                              |
| Only on return and on changes of screen | Until they move           | Nothing, but someone sitting at home would not see a friend start.                                                                                      |

The first is enough because the person who starts does not wait for anyone.

- **The list is not behind the flag.** A flag check asks PostHog up to once a minute for each person
  (ANALYTICS.md, "Feature flags"), and a gated list would turn every open app into a steady stream of
  those. The flag guards making a crew; anyone else's list is empty.
- **A quiet answer is empty,** by `ETag`.
- **A request that brings nothing new writes nothing.** The identity upsert reads the person's row first
  (`apps/api/src/auth/jit-upsert.ts`), so a poll does not rewrite it 120 times an hour.

**Where it shows** is one function, `placeInvitations`, pinned by `vectors/crews/placement.json` and
ported by each phone. The reasons behind its less obvious rules:

- **A card must not move the page under a finger.** One that arrives while home is on screen slides in
  only at the top of the page, a second after the last press. Otherwise only the count changes.
- **A card not drawn has not been seen,** so nothing is marked until it is, and its toast is still owed.
- **Said once means once on that screen.** Telling the server that home has said something takes that
  row off the next answer, half a minute later, while the person may still be reading. The card stays
  until Done or until they leave.
- **What is drawn keeps its place.** The list is newest first, so answering one card could reorder the
  rest under the person's hand.
- **The finish shows its own.** The question asked at a finish, or the crew's next puzzle, stands on
  that finish and is not also counted. Anything else waiting is only counted, because this is still a
  room.
- **Less motion changes the slide and not the place.** Someone who asked for less motion has more reason
  not to want the page to jump.

### A phone that is not being looked at

**A notification is a row of the list, said once.** Nothing about it is stored. It is sent when the
invitation is written, from the list its person would read at that moment, and only if the row is
`waiting` there. That one test is why mute, quiet, the 30 days between two questions and "one start, one
card" need no rules here: whatever the list does not say, a phone does not either.

| Step      | Where                                 | What                                                                                            |
| --------- | ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Written   | the API, in the transaction           | the invitation, as before                                                                       |
| Committed | `apps/api/src/crews/notifying.ts`     | for each: is it waiting, what are its words, which phones                                       |
| Asked     | `POST /internal/push/invitation`      | one request for each invitation, not waited for by the person who started                       |
| Sent      | the session, `apps/session/src/push/` | an alert for each phone, by the sender the Live Activity uses; its own topic and type           |
| Answered  | the API                               | the tokens Apple or Google says are gone are forgotten, unless they were registered again since |

- **A question waits 15 seconds.** Making a crew and starting its next puzzle is one press and two
  requests, so the question is written a moment before the puzzle that holds it back. The wait also
  spares somebody still looking at the finish, whose screen has shown it by then.
- **An Android phone is sent data, not words to show.** The app draws the notification, because only the
  app can put Join and Not now under it. Google carries it, through Firebase, and a phone is known by its
  installation ID, since Firebase is retiring the older tokens.
- **Sent again only when the connection failed.** Then nobody can say whether Apple or Google took it. Both copies
  have the invitation's id, so a phone shows one.
- **Lost is allowed.** A slow session, a restart or a fault loses a notification and nothing else: the
  invitation still waits on home. On a restart the API sends the questions it was holding.
- **A dead token is Apple's word for this app on this phone.** The session does not remember it for an
  alert, as it does for a Live Activity: the same phone can come back with the same token after signing
  out and in, and the API's table is the record.
- **The words are the app's own** for the same invitation, from the copy catalog, in English as the app
  is. A person is called by their name, whole.

## 6. Who is in the room, shown outside it

**The API asks the session, which already knows.** A chair is pulled up when that person has the room
open now. Presence is a set in the actor's memory and is never stored. `memberships` says who has ever
come in, which is not the same: the next morning the chairs would still be full.

- One private read on the session beside the two there now, `POST /internal/games/presence`, with up to
  50 game ids.
- The session answers from rooms already in memory (`getIfLive` in `apps/session/src/registry.ts`), so
  asking never wakes a sleeping room. A sleeping room has nobody in it.
- The API waits 300 ms at most and keeps an answer for 5 seconds, so twelve open apps are not twelve
  questions.
- **No answer is not "nobody".** `here` is then null, chairs are drawn at rest, and the sentence about
  who is in the room is left out.
- Only the crew's people are named. Someone else in the room is not mentioned.

**Colours.** Within a room the server spreads clashing colours apart in join order (D28), so one person
could be violet on the crew's page and gold in that crew's room. Each person therefore keeps one slot
in a crew, and starting a game copies the crew's slots onto it. The session gives those first and
spreads anyone else around them. Slots are kept for people still on their way: otherwise a stranger who
came in early would take one, and somebody would change colour in the middle of a solve. The board
snapshot, `playerConnected`, the pushed Live Activity and the share card all read the column. Since D40
each seat keeps a slot of its own, settled as its person comes in, and that comes before the column.

## 7. Abuse and privacy

**Strangers.** There is no search, and only people with a seat in the same finished room can be asked.
The link is the only other way in, and the person holding it presses Join.

**Being asked too often** is bounded by the limits on making crews and on adding people, by "these people
are already a crew", and by the 30 days between one person's questions to another.

**No Block button.** Everything a crew can send is a card inside the app from someone you have solved
with, and Not now, mute and leave each end it.

**Crew names** are read by people who did not choose them, signed out included. The display name's rules
apply (no control characters, no reversed text), and the name is never in a preview. Anyone in the crew
can rename it, and anyone can change it back.

**Leaving quietly.** Nobody is told. The chair is gone from the table, which people will see. Muted,
quiet and Not now leave no trace: the chair stays, "asked" stays, and no count anywhere is off by one.
So no words may promise that everyone was asked; what is true of everyone is that they can come in.

**What a crew reveals that a room did not,** to the people in it: that you are in a crew room now, and
which of its puzzles you solved. A room's members who are not in the crew are not told that there is
one.

**After removal** a person is sent the crew's name, if it has one, and nobody else's.

**Deletion.** Section 1. `created_by`, `asked_by` and `removed_by` keep an id with no name behind it, as
`cell_events` does.

## 8. What the server is not told yet

**The server hears of a crew when there is something to keep, and of a leaving when the time to undo it
has passed.** Both are the app's alone: no route, row or message changes.

**New crew keeps nothing.** It opens a crew's page with the reader at the table, and sends nothing. The
first of these makes the crew, once: a name is saved, the link is copied or shared, or a puzzle is started
with it, a game or one of Slop's. From then on the page is that crew's, without being drawn again. The
page has no invitations switch, no Replace crew link and no Leave crew before that, since there is nobody
to invite, no link and nothing to leave. Making a crew at a finish has people in it, and is sent at once.

- Starting needs the crew's id, so the crew is made first. If the puzzle is then refused, the crew stays,
  and the next try is for the same one.
- Safari lets a page write to the clipboard only inside the press. The link is still on its way then, so
  the page hands over a promise of it (`apps/web/src/lib/clipboard.ts`).

**Leaving waits eight seconds.** The crew and its invitations go from every list at once, and "You left
{crew}." stands with Undo. The time starts again when the pointer or the keyboard leaves the line. Undo
sends nothing, so it brings back what a leave and a rejoin would lose: the colour, how long somebody has
been in the crew, who can remove people, and a crew of one, which would have ended. Opening the crew's
page or its link meanwhile is Undo too. Each crew that is left has a line and a time of its own. In the
phone apps the line is on the crew's picture on Rooms, whose space stays until the page is moved.

- The app sends at once when it may not be there later: the page is hidden or closed, or the reader signs
  out. It also sends before the reader joins or makes a crew, or the limit of twenty would count a crew
  they have left. Someone who looks at another tab can no longer undo, which is the price of a leaving
  that is never lost.
- Focus moves to Undo, because the button that was pressed has gone and the line is the last thing on the
  page. Only focus from the keyboard holds the line: a mouse user's focus would hold it for good.
- A failure brings the crew back, with a sentence.
- Nothing is sent for an account that is being deleted. The deletion leaves its crews, and a request after
  it would write the person's name back (`apps/api/src/auth/jit-upsert.ts`).

**The question offers the quieter thing.** While the reader's invitations from the crew are on, Turn off
invitations stands beside Leave crew. When they are off or paused there is nothing to turn off.

**A puzzle being made comes first in a crew's line.** Home says "Theo is making a puzzle" before what is
being solved: making takes minutes, and a puzzle on the table can stay for days. The picture still shows
the one on the table. On the web a press on the picture opens the crew's page, where each has its way in.
Where the picture has a menu, the menu has a way into both.

## 9. What each app decides for itself

The answer is data and the words are each app's. `crewTitle` gives the names to say for a crew nobody
named, and each app joins them by its own list rules and has its own words for "Someone", "2 more" and a
crew of one. `tableSeats` gives an angle for each chair, and each app draws the table. Which chair is
pulled up, how a card moves and what a toast looks like belong to the platform.

## 10. The solved puzzles, laid out

A crew's solved puzzles lie round its table, one slab to each, in the colours of whoever solved them
(PROTOCOL.md section 12d, "Puzzles laid out"). Everyone in the crew sees all of them, the ones they missed
too, as colours and an order and never a letter.

**A place is stored, and so are the colours.** `crew_tiles` gets a row the first time anyone in the crew
asks after a puzzle is solved. Both could be worked out again, the places from the sizes of all that were solved
before and the colours from the room's log, but that is done once and a page is read often. The logs are read and the
stones worked out before the crew is locked. Under the lock what is there is read again, and only what differs is worked
out again, so two people who ask at once lay each puzzle once.

**They lie, and are counted, in the order they were solved.** At first a puzzle was laid when it joined and never moved,
so an old one added late lay outside newer ones. Now the stones are always what the rule gives for the crew's solved
puzzles from nothing, in the order of `vectors/crews/numbers.json`: one that joins late takes its place among those of
its time and the later ones are laid again after it, and one taken out lets the later ones close up. Those before it
stay.

The stored `number` is a puzzle's place in that order when its stone was last laid. So a floor is right when the numbers,
read in the order solved, are 1, 2, 3 with none left out, and each has a stone; from the first that is not so on,
everything is laid and numbered again. That one check finds a late puzzle, a gap left by one taken out, a floor from
before this rule and whatever an older server lays while a new one starts, so no migration moved anything. A number
and a stone are each one puzzle's alone and Postgres checks that row by row, so all that move give theirs up first.
`x` and `y`, the square of a grid for apps from before stones, stay as they were first given.

Every app takes the highest number for the last one solved. Puzzles of one size take each other's very places, so a
stone says its `gameId`, and an app keeps what it read of a puzzle only while its stone still says so. A floor that is
open is drawn anew when it reads that the order has changed.

**Each is a stone as large as it is.** The first floor gave every puzzle one square of a grid, so a mini
swam in a white border and the whole had an edge that was ruled. Now one square of a crossword is one unit
everywhere (`stone_x`, `stone_y`), a mini is a small stone and a Sunday a large one, and the edge is one that
grew. The rule is `vectors/crews/stones.json`, and what it weighs is in the README there: near the table, close
against the others and in line with them, no slivers left that nothing fills, and the whole in balance, so
that five lie round the table and not in a heap on one side. It is in whole numbers, so that
the same puzzles always come to the same floor. Only the server works it out. Up and down
counts for less than across, which makes a floor the shape of a phone.

When a puzzle older than all of them joins, the API lays fifty again in about a thirtieth of a second, two hundred in a
seventh and five hundred in seven tenths, once, and the crew is locked for less than a twentieth of a second of it.

**The colours are what the room wore.** `assignRoomSlots` over the room's seats with the crew's colours
given, as every other reader of a finished room works them out, frozen when the puzzle is laid. So a slab
stays as it was when somebody leaves, deletes their account or takes another colour. When a room comes to
keep its own colours, `paint` in `apps/api/src/crews/tiles.ts` is the one place to read them from instead.

**On the web** (`apps/web/src/crews/floor/`) the picture stands where the table's own picture stood, once the
crew has solved something, and is loaded only then. It is WebGL 2 with no library.

- **A picture in the page, and the whole screen on a press.** `/crews/{id}/puzzles` is the whole screen, so the
  browser's own way back leads to the crew's page, and out of a room to where it was opened from. In the page
  every finger is the page's, and on the whole screen every finger is the picture's: the picture that answered
  to both had to guess which was meant. It is one `<dialog>`, in the page or over it, so the canvas is never made
  twice.
- **The crystal is the one thing to learn** (`crystal.ts`). Pressed in its place on the table, the table comes up
  large, and its rim is there to be turned. Slid off the table it goes
  where it is put and lights what is there; let go fast it slides on. A pressed puzzle is taken up into it.
  Turned to the left that plays back, turned to the right it shows its back and on round its front again, and
  pressed until it gives it opens. Set back on the table the light goes out over all of them and every puzzle plays.
- **The rim takes the floor back** (`table.ts`, `rim.ts`), twelve puzzles a turn, until it is let go. Under a
  finger the only thing that answers at once is the table's own angle. The view does not move while the table is
  turned, so the point the finger is measured from never depends on what the finger does; it did once, and the
  table shook. A puzzle is there or it is not, with some give in the count, and goes and comes by itself in a
  quarter of a second. Animals go with their puzzles, and none walks to another until the table has been still.
  The first time somebody comes the rim rocks ten degrees and home, once the floor is at rest, and never once they
  have turned it: a hint, and the crystal stays the first thing to touch.
- **Nothing is ever seen through the table or a chair** (`seats.ts`, `lying.ts`). A puzzle that goes sinks and
  fades, and one that comes rises from below, since the table is up over them then. The first way was up, and a
  puzzle showed inside a chair's back.
- **The bell is the sound** (`bell.ts`). It stands by itself at the foot of the screen, where no puzzle and no card
  is ever under it, and the mark on its foot says whether there is sound.
- **A room is opened on purpose.** Eight tenths of a second of pressing, and a short press says what a long one
  would do. One the reader had no seat in gives a little and stops, hard.
- **A puzzle taken up swings sixteen degrees past flat** as it comes to the hand, so that it is seen to have
  another side. A finger takes it over at any moment.
- **How it turns, tips and goes home** is `PUZZLE-IN-HAND.md`'s, for every platform. The iPhone and the web do all
  of it, and Android is to follow.
- **Air hockey is played on it** (`AIR-HOCKEY.md`), with its glass as the puck and an animal at the far end. The
  iPhone, Android and the web (`hockey/`) have that.
- **Its back is the evening as a record** (`back/`, `LONG-PLAYER.md`): one line winding in, every square in the order it
  was placed, in the colour of whoever placed it, and who was there round it. It is baked in a worker as the puzzle leaves
  the floor, and is the clay alone until that is done.
- **It goes home in one movement** (`home.ts`), and a press on the way takes it up again. In the glass it is the same
  puzzle as on the floor, as large and lit as it was where it lay, and the one comes for the other a hair above that place
  (`lift.ts`, `stage.ts`). The crystal goes nowhere else until it lies there.
- **A chair kept for somebody** who has been asked is the same chair in frosted glass of their colour.
- **It hides nothing it does not have to.** In its place the crystal is no larger than its seat, and the table with
  its chairs keeps to the ground the first puzzle leaves it. Among minis all of it is smaller.
- **The animals.** The rarest title of each room stands on its puzzle as its white porcelain animal, one of each
  kind, on the last that earned it (`vectors/crews/standing.json`), and white everywhere by the recipe the finish
  draws them with (`endgame/titles/porcelain.ts`). Pressed, an animal says its title, whom it was for and the
  day, and its puzzle keeps only their squares. One the crystal comes upon gently gets up on it and rides, and
  one it runs into slides off. Where they end up is told to nobody and forgotten with the page.
- **Pages.** The first answer has every stone, so all of the floor is there from the start, blank, and the colours
  come in page by page. Nothing moves for it.
- **Light.** The floor has one sun and one lamp, and the lamp is in the crystal. `glass.ts` sends the sun through
  the crystal's own shape once and keeps where it comes down; the shader follows each pixel's light through the
  same shape, red, green and blue a little apart.
- **Nothing is drawn while nothing moves,** under a finger that keeps still too. Where a chip cannot keep up,
  fewer pixels are drawn and never fewer frames.
- **Where it cannot be drawn** (no WebGL 2, only a processor to draw with, the canvas taken away, the puzzles not
  coming, or a server that does not say where they lie) the page is its table, as for a crew that has solved
  nothing, and the row below.
- **For a keyboard and a screen reader** each puzzle is a button, laid out the same way under the arrow keys and
  said whole; each animal is one too; all that a finger does has a button or a slider, on screen while the
  keyboard is on them; and the list is a press away on the crew's page.
- **The last sixteen are in a row** (`latest/`), the last solved first, on a phone over the picture and beside it where
  there is room. The names come with the crew's page and the colours with the picture's own answer, which the page
  reads for both, so nothing is asked twice and the row does not wait for what draws the picture. A press gives the
  picture the whole screen with that puzzle taken up, one the reader missed too. With no picture a press goes into
  the room, and one they missed is not a button. The whole list opens in the row's place. A red dot is on what was
  solved since this browser last showed the account this crew's page, for as long as they are on it, and never on a
  first visit. The iPhone and Android have the row too, over the picture, with no red dot, and their list opens under the
  picture.
- **A slow hand shows a month** (`rings.ts`, `months.ts`, `MonthName.tsx`), by the iPhone's rules and with its numbers
  (`apps/ios/DESIGN.md`, "The crew's floor"): the lights go down on every puzzle but those solved in one month, by the
  reader's own calendar and time zone, and the month's name stands large at the top. The glass slid slowly asks, and so
  does a pointer that rests on the table or turns its rim. A mouse that is only over the floor asks nothing: it crosses
  puzzles on its way elsewhere and is left lying on one, and what it is over is lit and said on the card already. A finger
  is as slow as on the phone. A mouse may go faster in a larger window, by the shorter side over 620 and at most 2.4
  times, because the puzzles are larger there: at the phone's 150 pixels a second a made-up hand that went over a puzzle
  each four tenths of a second, of forty in a laptop's window, never had a month at all. Under 1160 pixels the way back
  is its arrow alone while there is a name; in a window under 620 high, where the table comes up as far as the top, the
  name is at the right; and close up the ground is before the puzzles under it. A keyboard and a screen reader have a
  slider that says each month with how many puzzles. A frame costs no more with a month lit: at 200 puzzles on an M1 Max,
  1440 by 900 at two pixels to a point, 3.0 ms with the picture finished, as before there were months. Android has
  the months by the same rules and numbers (`FloorRings.kt`).

`?demo=crew-floor` in development lays out a made-up crew's; `count`, `people`, `minis`, `on`, `full` and `wait`
change it, and `hard=1` or `hard=long` lays the puzzles whose backs are the hard ones.

## 11. A puzzle that joins a crew late, and one that leaves

**Asking and keeping are two acts.** A start does both: it asks the others to come, and it keeps the evening
with the crew. The first is worth nothing once the puzzle is solved and the second can be done at any time, so
a finish has a button for the second alone.

**Who sees what.** The only people who learn anything when a puzzle is added are those in the crew who were not
there: who played, when, for how long, and who filled which square. So a person who was there decides it, the
button names the crew, and the line under it names them. Nobody is notified, since a finished puzzle asks
nothing of anyone. It never joins without a line on the screen, whatever was pressed: Choose next puzzle where
exactly the crew solved, adding a person, making a crew.

**Two of a crew make an evening.** `crewsToOffer` is wider than `nearestCrew`, which goes on saying whose next
puzzle it is and whom to add. Pairs out of a larger crew play often, and asking them to make a crew of two
beside the one they have is how near copies come about. Where a crew is shared and none is near, since too many
of the others are new, the finish says "Solve another puzzle?" and making a crew is its last and quietest choice.

**The way out has no memory.** No column says who added a puzzle or who took it out. Whether the crew started
it is `games.crew_slots`, which is there for that and nothing else, and who started it is `games.created_by`.
Taking it out clears the first, so one that is added to another crew afterwards is an added one there, and
anybody who was in the room can take it out again. A puzzle whose crew has ended or was deleted is treated the
same when it is added to the next.

**Nobody is repainted.** Colours are the seats' own (D40). A room from before that has seats with none, coloured
by the rule with the crew's given first, so `keepColours` writes them down before the crew's go. Only somebody
whose seat has gone loses anything: `crew_slots` was all that remembered what they wore, and in a tile laid
afterwards their squares have an owner and no colour.

**Slop's waiting room keeps its crew** (`slop_rooms.crew_id`), which the API may not change and need not. Once
there is a game it is the game's own crew that anything reads. The sweep that gives a crew the game an older
API made looks for invitations still waiting, which a puzzle that was taken out does not have.

**A start still counts.** Starting, taking out and starting again would otherwise be a way past the twenty a
day, each with a notification. The invitations say that the crew was asked. They do not count toward going
quiet: a puzzle that was gone before somebody looked did not go by without them.

## 12. A crew invited to a puzzle that is being solved

**It is a start that comes late, and not a kind of its own.** `inviting.ts` runs the start's own rules for how
often, who is asked and what it says, over a room that exists. From then on nothing can tell the puzzle from one
the crew started, on any page or in any app already installed. What differs is who is left out: whoever has a
seat, and whoever the host removed.

**The host has to be in the crew.** Otherwise people the host has never met walk in, and the host cannot be told
why, since nobody outside a crew is told that there is one. Everyone else in the room came by a link that lets
anybody in, and expects as much. An app does not offer such a crew; the server refuses it with the code that says
these people are not together.

**The invitation is from whoever started the puzzle.** Every installed app says "{name} started {title}" of an
invitation, so `asked_by` is who did. Whoever pressed is not said and not stored. They cannot take the puzzle out
afterwards, unless they are who started it: that rule is the start's too. A press on the wrong crew is what the
eight seconds are for, and after those the host is in the crew and in the room to ask.

**`crew_slots` is there, and empty.** It being there says that the puzzle came with the crew and was not added at
the finish, which is what the way out and the count of a day read. It holds no colours because it gave none: each
seat has its own by then, written down first where a room from before had none, and whoever comes in is coloured
from the crew's chairs as they are that day.

**One invitation for a puzzle and a person, also from the wrong crew to the right one.** The puzzle can leave one
crew and go to another in a minute, and somebody can be in both. A second row would be a second notification, and
the database holds one row to a puzzle and a person. No row would leave out the one person who was wanted twice.
So the row they have is given to the crew that is invited now, with what they did with it. This is the only thing
that changes a row's crew.

**A day is counted by the invitations.** A crew's twenty starts are counted from `games.created_at`, and a room may
be days old when its crew is invited, so the latest `asked_at` of a game stands for it where there is one. An
invitation that went on to another crew is counted there. So however puzzles are moved about, each notification
is in some crew's twenty.

**How full the board is, in six words.** Half done is an invitation to help, and nearly done is an invitation to
watch. It is on every puzzle's invitation, since a start's grows old in the same way. The count is made in the
database, so no letter enters the API (INV-6). It is coarse for two reasons: the list is asked for every thirty
seconds by every open app and its `ETag` should hold, and a finer number would let somebody outside the room watch
a board fill. A full board that is not solved has a mistake in it, and is called nearly done like the one before
it. A notification does not say it, because what it says would be hours old when read.

**The eight seconds are the app's,** as for a leaving (section 8), and the app sends at once when it may not be
there later: the page is hidden or closed, or the reader leaves the room. If the puzzle is solved meanwhile, nothing
is sent, and the finish offers to add it.
