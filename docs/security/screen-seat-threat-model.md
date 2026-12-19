---
status: descriptive
---

# Screen seats: threat model

Status: written with the protocol (PROTOCOL.md section 12b), before the API routes, the
migration and the session's seat path exist. It is meant to be read cold by a reviewer before
that code is built. Where this document and PROTOCOL.md disagree, PROTOCOL.md wins and this
document is wrong.

## What is being defended

A **screen seat** is a TV paired to one room. It connects with its own credential, not a
person's: no user id, no membership, no presence. It reads what a member reads and writes one
thing, a playback cue that nudges the room's replay forward. Pairing is new authentication
surface: an unauthenticated device ends up holding a credential that reads a private room.

How pairing works, in four steps (PROTOCOL.md section 12b has the detail):

1. The TV calls `POST /screens` with no credentials and gets `{pairingId, code, pollSecret,
expiresAt}`. It shows the 6-character `code` and a QR of it. It keeps `pollSecret` to itself.
2. A member, inside the room in the app, types or scans the code:
   `POST /games/{id}/screens {code}`. That binds the pairing to the room and creates the seat.
3. The TV polls `POST /screens/{pairingId}/poll {pollSecret}`. Once the code is redeemed, the
   API mints the seat token and returns it. Until the seat is first used, a repeat poll mints
   a fresh token and ends the last, so a lost response costs a poll, not a new code.
4. The TV keeps the token in `localStorage`, fetches the game view with it (its first use),
   and connects to the room's WebSocket with `hello {protocolVersion, seat: token}`.

Pairing never starts from a link: no app redeems a code from a URL it was opened with.

The numbers:

| thing        | value                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| code         | 6 characters from 28 (`3479ABCDEFGHJKLMNPQRSTUVWXYZ`), CSPRNG, single use, 10 minutes                         |
| code space   | 28^6 = 481,890,304                                                                                            |
| `pollSecret` | 256 random bits, base64url, stored hashed, never shown, never in a URL                                        |
| seat token   | 256 random bits, base64url, stored as SHA-256 hex, never in a URL                                             |
| collection   | until the seat's first use, at most 2 min after the code expires; each collect replaces the token             |
| seat expiry  | 12 h after pairing, whenever the game ends; a game takes a screen however long ago it ended                   |
| seats a room | at most 4 counting the uncollected ones still collectable, counted and inserted under a per-game lock         |
| sockets      | at most 3 per seat; a fourth closes the oldest with `4001`, opened elsewhere                                  |
| re-read      | the session re-reads every connected seat's row at least every 30 s, hint or no hint                          |
| idle grace   | seat sockets keep the actor alive at most 2 h after the last member left; never reset by a seat               |
| handshakes   | 10 a minute per seat; 20 failed seat authentications per 10 minutes per client IP, in the API and the session |

## Assets

1. **The room's live content.** The board's letters as typed, who typed them, member display
   names and avatars, cursors, reactions, the check vote, and the replay position. Private to
   members.
2. **The play log.** `GET /games/{id}/keystrokes`: every keystroke with its letter, served
   only to members who were members when the game completed.
3. **The invite code.** The join capability. Whoever holds it can become a member (a kicked
   user is denylisted).
4. **The solution.** Never leaves the server (INV-6), for any caller.
5. **The TV's screen.** What a household sees. Its integrity matters: nobody should be able
   to put content on a stranger's TV at will.
6. **Member credentials.** A person's sign-in. Must never live on a shared screen.
7. **Service capacity.** Actors in memory, sockets, pairing rows, the code space.

## Actors

- **A guesser.** Anyone on the internet. Can call `POST /screens` freely and, with any
  account that is a member of some room, `POST /games/{id}/screens` with guessed codes.
- **A stranger with the TV in view.** In the room where the TV stands, or later at the same
  TV: sees the screen, may touch its browser.
- **A kicked member.** Was a member, now removed and denylisted.
- **A later joiner.** Joined after the game completed, so has no play log.
- **A malicious member.** A current member acting in bad faith.
- **A stolen token.** Anyone who has obtained a seat token, by reading the TV's
  `localStorage`, by malware on the TV, or by intercepting traffic.
- **A tricked member.** Not an attacker but a target: a member persuaded to redeem a code shown
  on someone else's screen.

## Every route and frame

| route or frame                           | caller          | what an attacker gains                                                                     | mitigation                                                                                                                                                                            |
| ---------------------------------------- | --------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /screens`                          | anyone          | a pending pairing of their own; flooding uses rows and code space                          | 10 per 10 min per IP; 10-minute life; codes unique among live pairings                                                                                                                |
| `POST /screens/{pairingId}/poll`         | anyone          | nothing without the `pollSecret`; one `404` for unknown, wrong secret, expired and spent   | 256-bit secret, constant-time compare, `no-store`; a fresh token per collect only until first use and at most 2 min past the code; 60 per min per pairing, 300 per min per IP         |
| `POST /games/{id}/screens`               | member          | with a guessed or seen code, puts the caller's own room on that TV; never a token          | membership required; single use; one answer for every bad code; 10 per 10 min per user, 30 per 10 min per IP; 4 seats a room, uncollected ones included, under a per-game lock        |
| `GET /games/{id}/screens`                | member          | the room's seat ids and who paired each; members already see the TV                        | member-only; no token, no hash                                                                                                                                                        |
| `DELETE /games/{id}/screens/{seatId}`    | member          | a member can disconnect any of the room's TVs (griefing)                                   | room-owned by ruling; the TV re-pairs in seconds; another game's seat is untouched and the answer is the same `204`                                                                   |
| `DELETE /screens/self`                   | seat credential | the holder disconnects that one seat                                                       | `401` for a token that names no seat, else `204`; nothing to protect, the holder could stop using it anyway                                                                           |
| `GET /tv/{code}`                         | anyone          | nothing: one static page for every code                                                    | never redeems, never reads the code                                                                                                                                                   |
| `GET /games/{id}` with `Seat`            | seat credential | the room's puzzle (`ClientPuzzle`), members, title; `inviteCode` in the lobby only         | own game only; `inviteCode` null once the first letter lands or the game ends (owner ruling, 2026-12-15); no solution type exists on the payload                                      |
| `GET /games/{id}/picks` with `Seat`      | seat credential | the letter-free picks; may be the read that chooses and stores them                        | own game only; completed games only, else `GAME_NOT_FOUND`                                                                                                                            |
| `GET /games/{id}/keystrokes` with `Seat` | seat credential | the play log                                                                               | completed games only, else `GAME_NOT_FOUND` before any entitlement; then only with the play-log entitlement                                                                           |
| any other route with `Seat`              | seat credential | nothing                                                                                    | `UNAUTHORIZED`; the API never maps a seat to a user                                                                                                                                   |
| `hello {seat}`                           | seat credential | a read-only live connection to the seat's own game                                         | check order version, token, game (a database read), seat's game, revoked, expired; the actor hydrates only after every check and the idle grace; handshake limits per seat and per IP |
| `heartbeat`, `requestSync`               | seat            | a fresh snapshot                                                                           | the same snapshot a member gets; `requestSync` at most 1 a second per seat socket                                                                                                     |
| `movePlayback` `cue`                     | seat            | moves the room's replay forward within the current touch; cannot pause, rewind or start it | only a seat with the play-log entitlement may cue; `stepPlayback` drops stale and backward cues (PROTOCOL.md section 9a); any member's touch overrides                                |
| mutations                                | seat            | nothing                                                                                    | `ROLE_FORBIDDEN`                                                                                                                                                                      |
| every other frame                        | seat            | nothing; no reply, so no oracle                                                            | dropped                                                                                                                                                                               |
| membership-changed `change: "screen"`    | API to session  | with a leaked internal bearer: forced re-reads                                             | the body is a hint; the session re-reads `revokedAt` and never revokes or restores on the body's word; the 30 s re-read makes the hint a shortcut, not the path                       |

## The guesser, and the rate limits

**The code alone never yields a token.** Redeeming a code binds a pairing to a room. The token
is minted only when the TV polls with the pairing's `pollSecret`, which the TV generated the
request for and never displays. A guesser who redeems the right code has made a stranger's TV
show the guesser's own room. They learn nothing about that TV and get no credential for any
room, theirs or the stranger's. This property is the one the API's tests must prove first:
redeem a code, then poll with every wrong secret and with none; each answer is the same `404`,
and the redemption response itself never carries a token.

**The arithmetic rests on client IPs.** Every number below counts guesses per client IP, the
address the edge reports for a request. That holds only for traffic that came through the
edge: a request that reaches the API or the session some other way can claim any address and
spread its guesses across as many as it likes. An IPv6 client is keyed by its /64, since one
host commonly holds a whole /64 and would otherwise have 2^64 keys of its own.

**What a hit is worth, and how often it happens.** A code is live only while a TV shows it,
at most 10 minutes. With `L` codes live at once, each guess hits with probability
`L / 481,890,304`. The proposed limits on `POST /games/{id}/screens`:

- 10 attempts per 10 minutes per user, success or not.
- 30 attempts per 10 minutes per client IP, success or not.

Accounts are cheap (a guest can join any room it has an invite to), so the IP limit is the one
that binds. One IP gets 4,320 guesses a day. With 50 codes live at any moment, a generous
number for this product, that is 4,320 × 50 / 481,890,304 ≈ 4.5 × 10^-4 hits per IP per day,
one hit in about 2,200 IP-days. A thousand-address botnet gets about one hit every two days,
on a TV chosen by chance, inside that TV's 10 minutes. The edge's rate-limit rules sit in front
of the API's own limiter and can tighten this without a deploy.

For comparison, the invite code is 32^8 ≈ 1.1 × 10^12. The pairing code is far smaller because
a person types it from across a room; its short life, single use and the token's separate
secret are what make that acceptable.

Considered and not proposed: a global cap on failed redemptions that locks pairing for
everyone. It turns the guesser into a denial of service on every TV. A global ceiling on live
pairings was also considered and dropped for the same reason: `POST /screens` is
unauthenticated, so anyone who can mint pairings fast enough, which is anyone whose addresses
are not held to the per-IP limit, could fill the ceiling and stop every TV in the world from
pairing. Per-IP limits bound one address without handing anyone a switch for everyone.

The seat token itself is 256 bits, so guessing one is hopeless; the failed-authentication
limits (20 per 10 minutes per client IP, in the API and in the session) exist to keep
credential spraying from costing database lookups, not because a token could be found.

## Pushing your room onto a stranger's screen

This is the worst a guesser or a stranger who saw a code can do. The stranger's TV then shows:

- the attacker's board, letters as typed, and the members' display names, avatars and colours;
- cursors, reactions (any emoji) and the check vote as they happen;
- the room's name and the puzzle's title, author and clues, which come from an uploaded
  document and can be any text;
- in the lobby, before the first letter, the attacker's invite QR;
- after completion, the replay, paced by the stranger's TV.

So the harm is unwanted content on someone else's screen for up to 12 hours: offensive names,
a puzzle whose clues are abuse, a stream of reactions. It is not a data leak; the content is
the attacker's own room. Mitigations:

- Only a TV showing a code, inside its 10 minutes, is reachable; a paired TV takes no new code.
- The person who was pairing notices at once: their own redemption fails with
  `SCREEN_CODE_INVALID` and their room does not appear.
- **Recommended for the TV's UI (not protocol):** on pairing, show the room's name and members
  large enough to read from the sofa, and keep a Disconnect control that a TV remote or a
  keyboard reaches in one press. Disconnect calls `DELETE /screens/self` and returns to a fresh
  code.

## The tricked member

The mirror image: an attacker shows a code on a screen they control and persuades a member to
"show the room on my TV". The member redeems it in their room and the attacker's device
collects a seat token for the member's room.

The attacker gains what a seat reads: the live room, the play log if that member was a member
at completion, and the invite code if the room is still in the lobby, which lets them join. A
member sharing the invite link would give them almost as much; what is new is that a seat is not
on the roster, so it is quieter than a joiner. Mitigations:

- A seat is never invisible: the room menu lists every live seat with who paired it and a
  Disconnect any member can press, and `board.screens` counts it for every member once it
  holds the play-log entitlement (a seat without it is listed but not counted, since it
  cannot follow or pace the replay).
- Pairing starts only inside a room, from an explicit Show on a TV action, never from a link or
  a scanned QR opened by the system camera (that lands on a page that redeems nothing).
- **Recommended copy at redemption (not protocol):** say plainly that anyone who can see that
  screen will see this room.

## The token in `localStorage` on a shared TV

The owner chose `localStorage` so a reload reconnects without a new code. The cost: anyone who
uses that TV's browser later can open the TV page and keep watching, or read the token from
the developer tools, until it expires or is revoked. What they get is bounded:

- one game only, read-only plus forward cues;
- at most 12 hours after pairing, whenever the game ends;
- gone the moment any member presses Disconnect, or the TV's own Disconnect is used (which
  revokes server-side and clears storage);
- never a person's sign-in: the TV holds no member credential, and the TV page must never read
  one even if the same browser has a member signed in.

A script injected into the web origin could read the token. A member session on the same
origin is worth more to such a script, so the seat token does not widen that exposure. The web
app sets no content security policy today; one would defend both, and the TV page, which loads
nothing but the app, is the easiest place to start.

The token never travels in a URL (the `hello` frame carries it, REST uses
`Authorization: Seat <token>`), so it stays out of access logs, browser history and `Referer`.
The implementation must keep it out of application logs too.

## A stolen token

Whoever holds a live seat token can, until expiry or revocation:

- watch the room live, fetch its game view, and once the game has completed, its picks and,
  if the seat holds the play-log entitlement, its play log;
- read the invite code while the room is in the lobby, before the first letter, or while a
  member has the join code on the TV (PROTOCOL.md section 9b), and so join as a member (see
  Decided). Otherwise, once a letter is placed, neither the view nor the board carries the code. The code never
  rotates, so a code read in the lobby keeps working for the rest of the game, after the token
  is revoked;
- if the seat holds the play-log entitlement, send cues. A cue only moves the replay forward
  within the touch the room is on, so the worst is skipping the room ahead to the end of each
  touch; any member's press overrides it. A seat without the entitlement cannot cue at all;
- if entitled, count in `board.screens`, which is the count every device's pacing goes by.
  That moves pacing to the seats (members' cues are then dropped, PROTOCOL.md section 9a, and
  followers hold at picks for the seat's pace) and nudges phones to default Watching together
  on. A seat that never cues leaves the room unpaced until a hold lapses, which degrades sync
  but breaks nothing. A seat without the entitlement is not counted and changes nothing;
- keep the game's actor in memory for at most 2 hours after the last member left. The grace is
  measured from that moment alone: reconnecting does not restart it, and once it has run out
  the session answers the seat's `hello` with close `1013` without hydrating, until a member
  returns;
- open at most 3 sockets (a fourth closes its oldest with `4001`, which shows on the real TV
  as "opened on another screen"), shake hands at most 10 times a minute, and ask for a
  snapshot at most once a second per socket.

If the token was taken while the TV was still collecting it (the pairing's `pollSecret` leaked
too), the thief and the TV can each mint a fresh token in turn until the seat's first use or 2
minutes past the code's expiry, whichever comes first; each mint ends the other's token. The
TV makes its first use within seconds of collecting, so that window is short.

It cannot write to the board, vote, check, react, move a cursor, appear on the roster, read
another game, or reach any route outside the four listed above.

## The kicked member

A kicked member is denylisted, so they cannot rejoin, redeem a code, list or disconnect seats.
By owner ruling **a kick does not revoke a seat**, even one the kicked member paired. If that
seat's TV is somewhere the kicked member can see, they keep watching until a remaining member
disconnects it or it expires. A kick after completion leaves the seat's play-log entitlement
as it was: the pairer was a member at completion, and the denylist row's `kicked_at` says the
kick came after. A kick before completion means the pairer was not a member at completion, so
the seat never gains the entitlement, whatever the `joined_at` copied at pairing says: it
cannot read the play log or pace. A pairer who deletes their account loses the seat its
entitlement too; the seat keeps working as the room's TV.
Mitigation: the room menu lists every TV with who paired it. **Recommended for the kick
confirmation (not protocol):** list the TVs the member paired, each with a one-tap Disconnect.

## The later joiner

A member who joined after completion has no play log, by the keystrokes gate. Pairing a TV
does not change that: the seat's entitlement is its pairer's, and the copied `joined_at` is
after `completed_at`, so the seat's keystrokes read is `NOT_PARTICIPANT`. Before completion no
seat is entitled and no seat reads the play log, which does not exist yet: the route answers
`GAME_NOT_FOUND` for an ongoing or abandoned game before it looks at entitlement. The same
entitlement decides pacing: such a seat's cue is dropped at the gate, and `board.screens` does
not count it, so it cannot take pacing from the member in `by` or silence anyone's cues. A later joiner can watch a TV an earlier member paired; the owner accepted that
the TV takes the room's entitlement.

## The malicious member

A member in bad faith can pair up to four TVs to the room, disconnect any of the room's TVs,
redeem a code they saw on someone else's TV (the stranger's-screen case, with a room of their
choosing), and pair a TV that outlives their own kick. None of this reaches beyond what a member
already reads. The cap of four bounds the resources one room can hold.

## INV-6: solutions never leave the server

A seat reaches exactly four routes and the member WebSocket stream:

- `GET /games/{id}` serves `ClientPuzzle`, a type with no solution field;
- `GET /games/{id}/picks` is letter-free, and served for a completed game only;
- `GET /games/{id}/keystrokes` carries letters members typed and the server broadcast as they
  were typed, never a solution value, and is served for a completed game only, so a seat
  never sees an ongoing game's log;
- the WebSocket carries the board as typed, cell indices for check marks, and the replay
  position.

No seat route reads a solution, and the analysis bundle and share links are not among them.
`packages/protocol`'s INV-6 structural test now includes the seat's welcome, the `screens`
notice, the poll response and the seat list, so a solution-typed field on any of them fails
the typecheck.

## What the implementation must test

1. A code alone never yields a token: redemption returns no token; every poll without the
   right `pollSecret` is the same `404`; a poll after the seat's first use, or 2 minutes past
   the code's expiry, is that `404`.
2. The token and the `pollSecret` are stored only as hashes. A collect before first use
   replaces the hash, and a socket admitted with the replaced token is closed `UNAUTHORIZED`
   by the next re-read.
3. Redemption counts every attempt against the per-user and per-IP limits, and a refusal for
   the cap or a limit leaves the TV's code redeemable. Two redemptions racing for
   the fourth place, one of them for a seat not yet collected, yield one seat.
4. A seat credential is refused on every route outside the four: enumerate the router, do not
   list by hand. `DELETE /screens/self` is `204` for a revoked or expired seat and `401` only
   for a token that names none.
5. The seat's reads: the picks and the play log of an ongoing or an abandoned game are
   `GAME_NOT_FOUND`, checked before the entitlement. The play log needs the entitlement: the
   copied `joined_at` at or before completion, and the pairer a member now or kicked after
   completion. A pairer kicked before completion, or one who deleted their account, gives
   none. A seat's read of the picks may be the first and write them, exactly as a member's.
   The seat's game view carries `inviteCode` only while the game is ongoing with
   `first_fill_at` null (no `game_state` row included), and `null` otherwise, still `200`.
6. A revocation closes every live socket of that seat with `DENIED`, and a frame racing it is
   never acted on. With the membership-changed hint dropped on the floor, the re-read still
   closes the seat within 30 seconds.
7. Expiry closes the socket 12 hours after pairing, and completion or abandonment moves no
   seat's expiry. A game that ended long ago still takes a screen.
8. No seat token or `pollSecret` appears in a URL or a log line.
9. A seat without the play-log entitlement never paces: its cue is dropped at the gate, and
   while it is the only seat connected, the member in `by` still paces. Completion entitles a
   connected seat whose pairer qualifies, and `board.screens` rises at once.
10. The idle grace runs from the moment the last member connection left and is never reset by
    a seat: a seat that reconnects, by any route and however often, is closed `1013` once the
    grace is spent, without hydrating the actor, and is admitted again as soon as a member is
    connected. Includes a passivated room and a session restart.
11. A seat handshake for a game that does not exist, or that fails any check, hydrates no
    actor: the game check is a database read.
12. A seat's fourth socket closes its oldest with `4001`. An eleventh handshake in a minute for
    one seat, and a seat handshake from an address past 20 failed seat authentications in 10
    minutes, are closed `1013`; the API answers that address's seat requests `429`.
13. A seat socket's second `requestSync` within a second is dropped; a member's is not.
14. A fall in `board.screens` goes out only after the settle, and a TV that drops and returns
    inside it sends nothing.
15. No app redeems a code from a URL it was opened with: a deep link, a universal link or
    `/tv/{code}` opens nothing that redeems, and does not pre-fill the code field.
16. `vectors/party/seat.json` green in the session's reader (gate, handshake, screens), the
    API's (reads, code) and every client's code reader.

## Decided

- **The join code on demand** (2026-12-19, DESIGN.md D35, amending the lobby-only ruling below
  without changing the REST view). Any member may turn the TV's join code on mid-game for a late
  arrival. While it is on, `board.screenOptions` and the `screenOptions` notice carry the invite
  code to every connection of the room, seats included, so a TV paired after the lobby can draw
  the QR. While it is off they never carry it, and the seat's game view still carries the code
  only in the lobby. What a token holder gains: the code, during exactly the time a member chose
  to put it on that screen for anyone in front of it to read. The lobby ruling's reasoning
  holds: no more than seeing the QR on the TV, a kicked user stays denylisted, and a joiner
  appears on the roster. A seat cannot turn the switch on: the gate drops its `setScreenOptions`.

- **The invite code on the TV: the lobby only** (owner ruling, 2026-12-15, replacing the earlier
  ruling that let a seat read it for the whole ongoing game). The TV draws the join QR only in
  the lobby, so the seat's game view carries `inviteCode` only then: while the game is ongoing
  and `game_state.first_fill_at` is null. From the first letter on, and once the game ends, the
  view is served with `inviteCode: null`. Why: a token holder anywhere could otherwise read a
  join code that never rotates at any point in the game, and accounts are free, so anyone joins
  with it (a full account seats as a solver, a guest as a spectator). The residual risk: a token
  stolen, or a TV operated, while the room is in the lobby still yields the code, which keeps
  working for the rest of the game after the token is revoked. That is no more than seeing the
  lobby QR on the TV; a kicked user stays denylisted, and a joiner appears on the roster. The
  code can also outlast the first letter by the session's write-behind window, about five
  seconds.
- **No window after a game ends** (owner ruling, 2026-12-15, replacing a bound of 2 hours after
  the game completed or was abandoned). Any member may pair a TV to a game at any time, and a
  seat lasts 12 hours from pairing whenever its game ends. What changes: a token taken from a
  finished room now works up to 12 hours after pairing rather than up to 2 hours after the end,
  and a TV can be paired to an old room. What it reaches does not grow. A finished room's board
  no longer changes, and the play log still follows the entitlement, which rests on membership
  at completion, so a later joiner who pairs a TV gets no play log. The invite code is never on
  a finished room's view. The seat cap, revocation and the room menu are unchanged. The idle
  grace still bounds the actor: a TV in an old room holds it for at most 2 hours after the last
  member left, then is closed `1013` until a member returns.
- **A seat without the play log never paces.** The gate drops its cue, and `board.screens`
  counts only entitled seats, so the step's `seatConnected` (`screens > 0`) and every
  follower's pacing and holds ignore it (PROTOCOL.md section 12b), with no change to section 9a,
  `playback.json` or the follower's fold.
- **The idle grace does not loop.** It runs from the last member's departure, survives
  passivation, and a seat's reconnect never resets it.
- **Sockets per seat:** 3, the oldest closed on a fourth with `4001`.
- **Revocation does not rest on the hint.** The session re-reads every connected seat at least
  every 30 seconds; the membership-changed hint only makes it sooner.
- **No global pairing ceiling.** With addresses an attacker can vary, it would be a switch that
  stops every TV from pairing (see the guesser).

## Open questions for review

- **Who disconnected a TV.** Members are not told. A note naming who pressed Disconnect would
  make griefing visible; it is not on the wire today.
- **The grace across a session restart.** The last member's departure is kept in memory that
  outlives the actor, not in the database, so a restart grants a TV alone in a room one fresh
  grace, counted from its first admission. Persisting it would close that; at one restart per
  deploy it is not worth a column yet.
