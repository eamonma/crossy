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
   API mints the seat token and returns it in that response, once.
4. The TV keeps the token in `localStorage` and connects to the room's WebSocket with
   `hello {protocolVersion, seat: token}`.

The numbers:

| thing        | value                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------- |
| code         | 6 characters from 28 (`3479ABCDEFGHJKLMNPQRSTUVWXYZ`), CSPRNG, single use, 10 minutes           |
| code space   | 28^6 = 481,890,304                                                                              |
| `pollSecret` | 256 random bits, base64url, stored hashed, never shown, never in a URL                          |
| seat token   | 256 random bits, base64url, stored as SHA-256 hex, never in a URL                               |
| seat expiry  | the earlier of 12 h after pairing and 2 h after the game completes or is abandoned              |
| seats a room | at most 4 live                                                                                  |
| sockets      | at most 3 per seat; a fourth closes the oldest                                                  |
| idle grace   | seat sockets keep the actor alive at most 2 h after the last member left; never reset by a seat |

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

| route or frame                           | caller          | what an attacker gains                                                                       | mitigation                                                                                                                                             |
| ---------------------------------------- | --------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /screens`                          | anyone          | a pending pairing of their own; flooding uses rows and code space                            | 10 per 10 min per IP; 10-minute life; codes unique among live pairings                                                                                 |
| `POST /screens/{pairingId}/poll`         | anyone          | nothing without the `pollSecret`; one `404` for unknown, wrong secret, expired and collected | 256-bit secret, constant-time compare, single collect, `no-store`; 60 per min per pairing, 300 per min per IP                                          |
| `POST /games/{id}/screens`               | member          | with a guessed or seen code, puts the caller's own room on that TV; never a token            | membership required; single use; one answer for every bad code; 10 per 10 min per user, 30 per 10 min per IP; 4 seats a room                           |
| `GET /games/{id}/screens`                | member          | the room's seat ids and who paired each; members already see the TV                          | member-only; no token, no hash                                                                                                                         |
| `DELETE /games/{id}/screens/{seatId}`    | member          | a member can disconnect any of the room's TVs (griefing)                                     | room-owned by ruling; the TV re-pairs in seconds; another game's seat is untouched and the answer is the same `204`                                    |
| `DELETE /screens/self`                   | seat credential | the holder disconnects that one seat                                                         | nothing to protect: the holder could stop using it anyway                                                                                              |
| `GET /tv/{code}`                         | anyone          | nothing: one static page for every code                                                      | never redeems, never reads the code                                                                                                                    |
| `GET /games/{id}` with `Seat`            | seat credential | the room's puzzle (`ClientPuzzle`), members, title; `inviteCode` while ongoing               | own game only; `inviteCode` null once the game ends (owner ruling, 2026-12-15); no solution type exists on the payload                                 |
| `GET /games/{id}/picks` with `Seat`      | seat credential | the letter-free picks                                                                        | own game only                                                                                                                                          |
| `GET /games/{id}/keystrokes` with `Seat` | seat credential | the play log                                                                                 | only if the pairer was a member at completion (`joined_at` copied at pairing, survives a kick)                                                         |
| any other route with `Seat`              | seat credential | nothing                                                                                      | `UNAUTHORIZED`; the API never maps a seat to a user                                                                                                    |
| `hello {seat}`                           | seat credential | a read-only live connection to the seat's own game                                           | check order version, token, game, seat's game, revoked, expired; one `UNAUTHORIZED` for unknown and expired                                            |
| `heartbeat`, `requestSync`               | seat            | a fresh snapshot                                                                             | the same snapshot a member gets                                                                                                                        |
| `movePlayback` `cue`                     | seat            | moves the room's replay forward within the current touch; cannot pause, rewind or start it   | only a seat with the play-log entitlement may cue; `stepPlayback` drops stale and backward cues (PROTOCOL.md section 9a); any member's touch overrides |
| mutations                                | seat            | nothing                                                                                      | `ROLE_FORBIDDEN`                                                                                                                                       |
| every other frame                        | seat            | nothing; no reply, so no oracle                                                              | dropped                                                                                                                                                |
| membership-changed `change: "screen"`    | API to session  | with a leaked internal bearer: forced re-reads                                               | the body is a hint; the session re-reads `revokedAt` and never revokes or restores on the body's word                                                  |

## The guesser, and the rate limits

**The code alone never yields a token.** Redeeming a code binds a pairing to a room. The token
is minted only when the TV polls with the pairing's `pollSecret`, which the TV generated the
request for and never displays. A guesser who redeems the right code has made a stranger's TV
show the guesser's own room. They learn nothing about that TV and get no credential for any
room, theirs or the stranger's. This property is the one the API's tests must prove first:
redeem a code, then poll with every wrong secret and with none; each answer is the same `404`,
and the redemption response itself never carries a token.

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
everyone. It turns the guesser into a denial of service on every TV.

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
at completion, and the invite code while the game is ongoing, which lets them join. A member
sharing the invite link would give them almost as much; what is new is that a seat is not on
the roster, so it is quieter than a joiner. Mitigations:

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
- at most 12 hours after pairing, and at most 2 hours after the game ends;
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

- watch the room live and fetch its game view, picks and, under the pairer's gate, its play log;
- read the invite code while the game is ongoing, and so join as a member (accepted by owner
  ruling; see Decided);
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
- open at most 3 sockets; a fourth closes its oldest.

It cannot write to the board, vote, check, react, move a cursor, appear on the roster, read
another game, or reach any route outside the four listed above.

## The kicked member

A kicked member is denylisted, so they cannot rejoin, redeem a code, list or disconnect seats.
By owner ruling **a kick does not revoke a seat**, even one the kicked member paired. If that
seat's TV is somewhere the kicked member can see, they keep watching until a remaining member
disconnects it or it expires. The seat's play-log entitlement is also unchanged, because it
rests on the pairer's `joined_at` copied at pairing, not on a membership row the kick deletes.
Mitigation: the room menu lists every TV with who paired it. **Recommended for the kick
confirmation (not protocol):** list the TVs the member paired, each with a one-tap Disconnect.

## The later joiner

A member who joined after completion has no play log, by the keystrokes gate. Pairing a TV
does not change that: the seat's entitlement is its pairer's, and the copied `joined_at` is
after `completed_at`, so the seat's keystrokes read is `NOT_PARTICIPANT`. The same
entitlement decides pacing: such a seat's cue is dropped at the gate, and it never counts as a
connected seat for `stepPlayback`, so it cannot take pacing from the member in `by` or silence
anyone's cues. A later joiner can watch a TV an earlier member paired; the owner accepted that
the TV takes the room's entitlement.

## The malicious member

A member in bad faith can pair up to four TVs to the room, disconnect any of the room's TVs,
redeem a code they saw on someone else's TV (the stranger's-screen case, with a room of their
choosing), and pair a TV that outlives their own kick. None of this reaches beyond what a member
already reads. The cap of four bounds the resources one room can hold.

## INV-6: solutions never leave the server

A seat reaches exactly four routes and the member WebSocket stream:

- `GET /games/{id}` serves `ClientPuzzle`, a type with no solution field;
- `GET /games/{id}/picks` is letter-free;
- `GET /games/{id}/keystrokes` carries letters members typed and the server broadcast as they
  were typed, never a solution value;
- the WebSocket carries the board as typed, cell indices for check marks, and the replay
  position.

No seat route reads a solution, and the analysis bundle and share links are not among them.
`packages/protocol`'s INV-6 structural test now includes the seat's welcome, the `screens`
notice, the poll response and the seat list, so a solution-typed field on any of them fails
the typecheck.

## What the implementation must test

1. A code alone never yields a token: redemption returns no token; every poll without the
   right `pollSecret` is the same `404`; a second poll after collection is that `404`.
2. The token and the `pollSecret` are stored only as hashes; the plaintext token appears in
   exactly one response.
3. Redemption counts every attempt against the per-user and per-IP limits, and a refusal for
   the window, the cap or a limit leaves the TV's code redeemable.
4. A seat credential is refused on every route outside the four: enumerate the router, do not
   list by hand.
5. The keystrokes gate for a seat uses the copied `joined_at`, and still holds after the pairer
   is kicked.
6. A revocation closes every live socket of that seat with `DENIED`; a frame racing it is never
   acted on.
7. Expiry closes the socket at the earlier bound, and completion brings a live seat's bound
   forward.
8. No seat token or `pollSecret` appears in a URL or a log line.
9. A seat without the play-log entitlement never paces: its cue is dropped at the gate, and
   while it is the only seat connected, the member in `by` still paces.
10. The idle grace runs from the moment the last member connection left and is never reset by
    a seat: a seat that reconnects, by any route and however often, is closed `1013` once the
    grace is spent, without hydrating the actor, and is admitted again as soon as a member is
    connected. Includes a passivated room and a session restart.
11. A seat's fourth socket closes its oldest.
12. `vectors/party/seat.json` green in the session's reader (gate, handshake, screens) and in
    every code reader.

## Decided

- **The invite code on the TV** (owner ruling, 2026-12-15). A paired TV may read the room's
  invite code for the whole ongoing game; the TV draws the join QR only in the lobby. So a
  stolen seat token, or a TV a passer-by can operate, is a way to join while the game is
  ongoing. That is accepted: it is no more than seeing the lobby QR, a kicked user stays
  denylisted, and a joiner appears on the roster.
- **A seat without the play log never paces.** The gate drops its cue, and `board.screens`
  counts only entitled seats, so the step's `seatConnected` (`screens > 0`) and every
  follower's pacing and holds ignore it (PROTOCOL.md section 12b), with no change to section 9a,
  `playback.json` or the follower's fold.
- **The idle grace does not loop.** It runs from the last member's departure, survives
  passivation, and a seat's reconnect never resets it.
- **Sockets per seat:** 3, the oldest closed on a fourth.

## Open questions for review

- **Pairing rows under a flood.** Per-IP limits bound one address. A global ceiling on live
  pairings (proposed: 100,000, beyond which `POST /screens` answers `429`) bounds a botnet's
  pressure on the code space.
- **Who disconnected a TV.** Members are not told. A note naming who pressed Disconnect would
  make griefing visible; it is not on the wire today.
- **The grace across a session restart.** The last member's departure is kept in memory that
  outlives the actor, not in the database, so a restart grants a TV alone in a room one fresh
  grace, counted from its first admission. Persisting it would close that; at one restart per
  deploy it is not worth a column yet.
