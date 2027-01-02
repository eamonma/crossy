---
status: normative
---

# Crossy Realtime Protocol, version 1

Status: draft 1, for review. Date: 2026-07-07.
Consumers: the session service (TypeScript), the web client (TypeScript), the iOS client (Swift).
Precedence when sources disagree: conformance vectors, then this document, then any implementation. For facts this protocol owns (wire format, message schemas, completion and comparator semantics, reconnect, roles), this document is normative over `DESIGN.md` prose, which links rather than restates.
Key words MUST, SHOULD, MAY follow RFC 2119.

## 1. Principles

- **Server-authoritative.** The session service assigns the order of all board mutations. Clients predict locally, then reconcile to the server's order.
- **Sequenced events vs ephemeral notices.** Anything that changes durable game state carries a per-game sequence number (`seq`). Presence and cursors do not.
- **Per-cell last-write-wins under a total order.** There is no compare-and-swap and no conflict message; the later event stands, attributed to its writer.
- **Full-snapshot resync.** Reconnection always transfers the whole board: at the 25x25 cap, roughly 30 KB of raw JSON (a per-cell `{v, by}` with a UUID `by`), well under 20 KB with `permessage-deflate`, which the repeated nulls and handful of participant UUIDs compress heavily. Handwritten letters (section 4) add to it: a 25x25 full of hands of 107 bytes is about 130 KB raw and 65 KB compressed. There are no deltas.
- **Idempotent commands.** Every mutating command carries a client-generated `commandId`. The server drops duplicates silently, so re-sending a command still within the recent-command window is safe (section 8); a command that has aged out of the window is dropped by the client rather than re-sent, since re-applying it could regress newer state.

## 2. Transport and handshake

- Endpoint: `wss://{session-host}/games/{gameId}/ws`
- Framing: one JSON object per text frame, UTF-8.
- The first frame from the client MUST be `hello`. Anything else: `error UNAUTHORIZED` (fatal), close `1008`.

`hello` (client to server):

```json
{
  "type": "hello",
  "protocolVersion": 1,
  "token": "<access JWT>",
  "resumeFromSeq": 123,
  "utcOffsetMinutes": -300
}
```

- `token`: the identity provider's access token. The server verifies it locally against the provider's published keys, resolves the user, and checks the denylist and membership for `gameId` (order pinned below).
- `protocolVersion`: integer. The server supports the current version N and N-1. Anything else: `error PROTOCOL_VERSION_UNSUPPORTED` (fatal, message names the supported range), then close. At v1 the supported set is exactly `{1}`: N-1 is 0, which is not a real version, and frozen `vN-1` vectors exist only after the first bump (section 14). The range widens to `{N-1, N}` from v2 on.
- `resumeFromSeq`: optional and informational; the server replies with a full snapshot regardless.
- `utcOffsetMinutes`: optional. How far the sender's clock is from UTC as it sends the `hello`, a whole number of minutes from -720 to 840, ahead of UTC positive: -300 for Toronto in winter, 780 for Auckland in summer. A client reads its clock afresh for every `hello`, reconnects included, and sends the number and never the name of a time zone. Anything but such a number is ignored and the `hello` is handled as if it were absent: a clock that makes no sense never refuses anybody. The session keeps it with the record of when that person was in the room (DESIGN.md D41, D42) and nowhere else. No frame and no route carries it to anyone, the sender included, and it changes nothing in the handshake. A screen seat's is ignored, since a screen is not a person. `vectors/handshake/utc-offset.json` pins what is kept.

A screen seat (section 12b), a paired TV, sends `seat` in place of `token`:

```json
{ "type": "hello", "protocolVersion": 1, "seat": "<seat token>" }
```

- `seat`: the seat's token, 43 characters of base64url (section 12b). A `hello` carries exactly one credential: both `token` and `seat`, neither, or a `seat` that is not a string is `UNAUTHORIZED`.

**Handshake check order.** After the first-frame-is-`hello` gate above, the server runs the fatal checks in this fixed order and returns the first failure: protocol version (`PROTOCOL_VERSION_UNSUPPORTED`), token (`UNAUTHORIZED`), game exists (`GAME_NOT_FOUND`), denylist (`DENIED`), then membership (`NOT_PARTICIPANT`). The denylist is checked strictly before membership. A kick removes the membership row and writes the denylist (section 12), so a kicked user has no membership: if membership ran first the server would answer `NOT_PARTICIPANT` and `DENIED` would be unreachable for exactly the kicked users it exists for. Denylist-first surfaces the informative `DENIED` to a kicked user.

**Seat check order.** A `hello` with `seat` runs the same gate in the same places: protocol version (`PROTOCOL_VERSION_UNSUPPORTED`), the seat token (`UNAUTHORIZED` when it is not 43 characters of base64url or its hash names no seat), game exists (`GAME_NOT_FOUND`), the seat is this game's (`NOT_PARTICIPANT`), not revoked (`DENIED`), then not expired (`UNAUTHORIZED`). Revocation is checked before expiry for the reason denylist precedes membership: a TV a member disconnected learns that, not that its pairing lapsed. The seat path checks that the game exists with a database read, never by hydrating its actor: a seat that fails any check costs no actor. Rate limits come first (section 12b: a seat or an address over its handshake limit is closed `1013` with no error frame). A seat that passes every check is admitted, unless the room has had no member connected for longer than the seat's idle grace (section 12b), when it is closed `1013` with no error frame. Only a seat that passes every check and the grace test hydrates the actor. The handshake cases of `vectors/party/seat.json` pin the order, the expiry bounds and the seat's play-log entitlement; the idle grace and the limits need a clock and are the session's to test.

`welcome` (server to client) on success:

```json
{"type":"welcome","protocolVersion":1,"self":{"userId":"...","role":"solver"},"board":{ ... }}
```

For a seat, `self` is `{"kind":"screen","seatId":"..."}`: no `userId`, no `role`. A member's `self` is unchanged and carries no `kind`, so a decoder tells the two apart by `self.kind`. Only the web's TV view decodes a seat's `welcome`.

**Open question (unresolved):** which version `welcome.protocolVersion` echoes once N-1 is a real version. When a client speaks N-1, the server could echo the negotiated version (N-1) or its own current N. At v1 this is moot because the supported set is `{1}`, so the field is always `1`; a ruling is due before the first version bump.

The connection is then live: the server pushes events and notices; the client may send commands.

**The `welcome` can take up to 20 seconds.** While a server stops, the next one waits for the rooms the first still has. A client MUST keep the socket it has until the `welcome` or a close, and shows what it shows while it connects. Past that the server closes with `1001`.

Close codes: `1000` normal, `1008` after any fatal error, `1001` the server is stopping, or the room must be loaded again (clients reconnect on `1001`, and the next `welcome` has the room as it is stored), `1013` a screen seat told to try again later, sent away from a room with no member connected or over a handshake limit (section 12b; the TV keeps its token and tries again in 60 s), `4001` a screen seat's socket evicted by a newer one, opened elsewhere (section 12b; the TV does not reconnect).

## 3. Conventions

- `type`: string, camelCase, required on every message.
- `cell`: integer index into the row-major grid, 0-based. `row = floor(cell / cols)`, `col = cell mod cols`.
- Values: strings matching `^[A-Z0-9]{1,10}$` after normalization. Normalization is ASCII-only (`a-z` to `A-Z`, every other code point unchanged); locale-aware casing MUST NOT be used, so the TypeScript and Swift ports agree byte for byte (INV-1). Clients SHOULD uppercase before sending; the server normalizes regardless. `null` means empty. Multi-character values are rebus entries.
- `seq`: integer, per game, starting at 1, contiguous, assigned only by the server.
- `commandId`: client-generated UUIDv4, unique per command.
- `at`: ISO 8601 UTC timestamp, server clock only. Clients never supply timestamps.
- Unknown fields MUST be ignored (forward compatibility). Unknown notice types from the server: ignore and log. This holds whether or not the unknown type would have carried a `seq`; the receiver cannot tell, and section 7's contiguous-`seq` check then resyncs if a `seq` was in fact skipped. A genuinely new sequenced event type is a breaking change that bumps the version (section 14), so it never appears within a negotiated version. Unknown command types from a client: `error UNKNOWN_TYPE` (non-fatal).

## 4. The board payload

Used inside `welcome` and `sync`. The puzzle itself (geometry, numbers, circles, clues) comes from REST (section 12) and is immutable per game; the board payload carries only mutable state.

```json
{
  "seq": 412,
  "status": "ongoing",
  "firstFillAt": "2026-07-07T19:02:11Z",
  "completedAt": null,
  "abandonedAt": null,
  "cells": [ {"v":"A","by":"<userId>"}, {"v":null,"by":null}, ... ],
  "checkedWrongCells": [3, 17],
  "checkCount": 1,
  "checkVote": null,
  "participants": [ {"userId":"...","displayName":"Ana","avatarUrl":"https://...","color":"#7F77DD","role":"host","connected":true} ],
  "cursors": [ {"userId":"...","cell":17,"direction":"across"} ],
  "recentCommandIds": ["<uuid>", "..."],
  "stats": null,
  "playback": null,
  "screens": 0,
  "screenOptions": { "openClues": false, "joinCode": false }
}
```

- `cells` has length `rows * cols`. Black squares are present, always `{"v":null,"by":null}`, and immutable. A cleared or no-op'd playable cell keeps a non-null `by` (the writer or clearer), so `{"v":null,"by":null}` is reserved for black squares and never-written cells, while `{"v":null,"by":"<userId>"}` is a cell a writer set or cleared to null. This matches section 6 (a `cellSet` for a clear updates `by`) and the reducer vectors (section 13), which list such cells explicitly in `then.state.cells`.
- A pencilled cell carries `"p": true` (`{"v":"A","by":"<userId>","p":true}`; D33). `p` is absent on ink, on null cells and on black squares, never `false` on the wire, so a board with no pencil is byte-identical to one before pencil existed. A pencil letter is a letter: it fills the cell, is attributed by `by` like ink, and counts for completion and the check (section 10). `p` changes how the letter looks and what it says ("I think"), never what it counts as. It carries nothing about the solution (INV-6).
- A handwritten letter's cell carries `h`, the hand it was written in, as text (`{"v":"A","by":"<userId>","h":"AQECZms1QGZ0zWA"}`; D54). `packages/hand/HAND.md` is the format: at most 360 characters. `h` is absent on a typed letter, on null cells and on black squares, so a board with no handwriting is byte-identical to one before hands existed. `p` and `h` are independent: a guess may be handwritten. `h` is how the letter looks and nothing else. It takes no part in comparing, checking, completing or moving about the board, and says nothing about the solution (INV-6). A client that cannot read an `h`, or does not know of it, shows the letter in print.
- `checkedWrongCells` is the standing room-check marks (section 10): the playable cells whose value failed the comparator at the game's most recent accepted check and whose value has not changed since, ascending, `[]` when none stand. `checkCount` is the game's total accepted checks, `0` before the first. Both are cell indices and a count, never values or answers (INV-6). They ride every snapshot, so reconnect and resync heal the marks with no delta replay.
- `checkVote` is the open check vote (section 10; D32), `null` when none is open, else the object `{"openedSeq", "by", "electorate", "approvals", "rejections", "needed", "expiresAt"}`: `openedSeq` is the `seq` of the vote's `checkVoteOpened` (the vote's identity, the `voteSeq` a ballot names); `by` is the proposer; `electorate` is the frozen ascending userId array of eligible voters (host and solver members connected when the proposal was accepted, INV-1); `approvals` and `rejections` are the ascending userIds who have voted each way, and `approvals` starts as `[by]` because the proposal is the proposer's approval; `needed` is `floor(electorate.length / 2) + 1`, the strict majority, carried so no client reimplements the arithmetic; `expiresAt` is the absolute ISO 8601 timeout, stamped by the session adapter like `at`. Every userId array is ascending ASCII byte order (INV-1). One vote is open at a time per game. `checkVote` rides every snapshot, so a client reconnecting mid-vote heals the whole vote with no delta replay. It carries no cell values or answers (INV-6).
- `status` is one of `ongoing`, `completed`, `abandoned`. `stats` is non-null only when completed: `solveTimeSeconds` = `completedAt` − `firstFillAt`; `totalEvents` = the terminal event's `seq` − 1 (the count of sequenced events before it); `participantCount` = distinct users who sent at least one accepted mutation (not mere joiners, not spectators), computed as `DISTINCT user_id` over `cell_events` on the completion path, since it is not derivable from the board snapshot (last writer per cell only) nor from actor memory (lost on passivation); `checkCount` = the same permanent count the board payload carries, frozen at completion; `activeSolveSeconds` = `solveTimeSeconds` with idle collapsed: the same endpoints and the same rounding, minus the total milliseconds of every gap of `SITTING_GAP_MS` (1,800,000 ms) or more between consecutive cell events, clamped at 0 (the sittings partition, DESIGN.md D29; a gap of exactly the threshold collapses); `sittingCount` = the number of sittings, the maximal runs of cell events whose consecutive gaps are all under `SITTING_GAP_MS`. `activeSolveSeconds` and `sittingCount` are additive (2026-07-16): stats frozen before they shipped lack them, they are never backfilled, and a client MUST tolerate their absence, falling back to `solveTimeSeconds`. Where stats render, active time is the headline time stat and the sitting count is context, never a second stat (D29).
- `playback` is the room's position in the replay of a completed game (section 9a): `null` until a member's first press, else `{"rev", "touchRev", "fp", "row", "state", "by"}`, plus `word` while a member is showing one. It is always `null` while the game is not completed. A client resets its playback ordering from it (section 9a). Additive (section 14): an older server omits it, and a client reads absence as `null`.
- `screens` is how many screen seats (section 12b) with the play-log entitlement hold at least one open socket to the room, as last announced: seats, not sockets, a rise at once and a fall after a short settle. It is the seat count pacing goes by (section 9a). A `screens` notice (section 6) follows every change. Additive (section 14): an older server omits it, and a client reads absence as `0`.
- `screenOptions` is what the room's TV shows on demand (section 9b): `{"openClues", "joinCode"}`, two booleans, plus `inviteCode` while `joinCode` is on. Both are `false` until a member turns one on, and always `false` while the game is not `ongoing`. A `screenOptions` notice (section 6) follows every accepted change. Additive (section 14): an older server omits it, and a client reads absence as both off.
- `recentCommandIds` is the last K applied `commandId`s, letting a client confirm and clear overlay entries whose echo fell inside a gap (section 8; DESIGN.md section 6).
- Each participant carries `avatarUrl`, an opaque nullable string. It is resolved server-side, once, where the display name is (DESIGN.md section 8), and is the same field on every participant-carrying payload: the `welcome` and `sync` participants, `playerConnected` (section 6), and the `GET /games/{id}` member listing (section 12). A client renders the image when it is present and falls back to its existing initial avatar when it is `null`, while loading, or on a load error; `null` is a first-class value, not an error. The value is opaque by contract: a client MUST NOT infer which provider produced it or reconstruct any input to it. The server never puts an email or any hash input on the wire (DESIGN.md INV-6 spirit).
- Each participant's `color` is display-only, `#RRGGBB`. A client never paints the raw value: it buckets the 24-bit value mod 12 into the frozen identity roster (`vectors/identity/roster.json`) and paints the slot's ground variant. The server assigns the value room-aware (DESIGN.md D28): a member keeps their stable hash color unless its roster slot is already claimed in the room, in which case the emitted value buckets to a perceptually distant free slot (`vectors/identity/room-colors.json`). In a crew's room the crew's own colours are given first (section 12d). The room keeps the slot each person was given, and it changes only when they choose another (section 12g). The client bucketing contract is unchanged.
- Solutions are never present in any message on this protocol (DESIGN.md INV-6).

## 5. Client to server messages

| type | role required | fields | notes |
| --- | --- | --- | --- |
| `hello` | any authenticated, or a screen seat | see section 2 | first frame only |
| `placeLetter` | host, solver | `commandId`, `cell`, `value`, `pencil?`, `hand?` | board mutation; `pencil: true` writes pencil (D33); `hand` is the letter as it was written (D54) |
| `clearCell` | host, solver | `commandId`, `cell` | board mutation; value becomes null |
| `moveCursor` | any member | `cell`, `direction` | ephemeral; at most 10/s; spectator cursors suppressed client-side by default |
| `react` | any member | `emoji`, `cell`, `count?` | ephemeral; at most 5/s; any role incl. spectator; legal in any status; `count` 1 to 20 (section 9) |
| `flare` | host, solver | `cell`, `direction` | ephemeral; calls the room to a clue; ongoing games only; at most 1 per 5 s per user; invalid sends dropped silently (section 9) |
| `checkPuzzle` | host, solver | `commandId` | proposes a room check vote; grid must be full |
| `castCheckVote`| host, solver | `commandId`, `voteSeq`, `approve` | casts one ballot on the open check vote |
| `movePlayback` | member who may drive; a seat for `cue` only | `fp`, `row`, `state`, `via`, `nonce`, `since` (cue only), `word` (paused press only) | moves the room's replay of a completed game; ephemeral; invalid sends dropped silently; rate-limited (section 9a) |
| `setScreenOptions` | any member | `openClues?`, `joinCode?` | turns what the room's TV shows on demand on or off; ongoing games only; ephemeral; invalid sends dropped silently; rate-limited (section 9b) |
| `heartbeat` | any, seats included | none | every 15 s |
| `requestSync` | any, seats included | none | server replies `sync` |

`direction` is `"across"` or `"down"`.

**A screen seat** (section 12b) may send `heartbeat`, `requestSync` and, if it holds the play-log entitlement, `movePlayback` with `via` exactly `cue`, and nothing else. Its `placeLetter`, `clearCell`, `checkPuzzle` or `castCheckVote` is answered `ROLE_FORBIDDEN` with the `commandId`, so a broken TV build fails loudly; every other frame it sends, an unknown type included, is dropped with no reply. A seat the session knows is revoked or expired has no frame acted on: the session answers with the fatal `DENIED` or `UNAUTHORIZED` and closes. Section 12b has the whole gate as a table, and `vectors/party/seat.json` pins it.

Validation and error mapping (non-fatal unless stated):

- game not ongoing: `GAME_NOT_ONGOING`
- `cell` out of range, or a black square: `INVALID_CELL`
- `value` fails the pattern: `INVALID_VALUE`
- `pencil` present and not a boolean: `INVALID_VALUE`. Absent or `false` is ink; a client sends the key only for pencil. `clearCell` has no flag: a cleared cell is neither pencil nor ink.
- `hand` never refuses a letter (D54). The session reads it with `packages/hand` before the letter reaches the engine. One that does not read is dropped, and logged by its reason and without its content; the letter stands as if it had been typed. One that is not text reads as absent. `clearCell` has no hand.
- `checkPuzzle` while any playable cell is empty: `GRID_NOT_FULL`
- `checkPuzzle` while a check vote is already open: `VOTE_PENDING`
- `castCheckVote` with no matching open vote, or naming a stale `voteSeq`: `NO_VOTE_OPEN`
- `castCheckVote` from a sender outside the frozen electorate: `NOT_ELECTOR`
- `castCheckVote` from a sender who has already voted (the proposer approved at proposal time): `ALREADY_VOTED`
- role too low for the message, or a mutation from a screen seat: `ROLE_FORBIDDEN`
- over a rate limit: `RATE_LIMITED`
- duplicate `commandId`: dropped silently; no error, no event (the state it produced, if any, arrives via events or sync)

**Client send guidance (non-normative).** A client SHOULD suppress a clear that would be a no-op: pressing Space or Backspace on an already-empty cell sends nothing. The server accepts such a `clearCell` and still emits one `cellSet` for it (section 6), which consumes a `seq` for no state change, so not sending it is the client-side optimization. This is guidance, not a validation rule: a no-op clear that does arrive is accepted and echoed like any other.

## 6. Server to client messages

**Sequenced events.** These carry `seq`, and they are exactly the messages that mutate durable state.

`cellSet`, emitted for **every** accepted `placeLetter` or `clearCell`, including overwrites and no-ops (a `placeLetter` with the current value, a `clearCell` on an empty cell). Exactly one `cellSet` per accepted command, so the writer always receives an echo to clear its overlay (INV-10) and the server never silently swallows an accepted command. A no-op still consumes a `seq` and updates `by`; it does not move `firstFillAt`. (A duplicate `commandId` is the distinct case in section 5: dropped, no event.)

```json
{
  "type": "cellSet",
  "seq": 413,
  "cell": 17,
  "value": "A",
  "by": "<userId>",
  "commandId": "<origin>",
  "at": "2026-07-07T19:02:11Z"
}
```

`value` is a string or `null` (a clear). `commandId` echoes the originating command so the writer can clear its optimistic overlay.

**Pencil.** A `cellSet` whose written value is pencil carries `"pencil": true` (D33); ink and every clear carry no `pencil` key. The event sets the cell's `p` (section 4) from the command: a pencil write sets it, an ink write or a clear drops it. Every combination follows the rules above unchanged: a pencil write, a same-letter pencil-to-ink write, and an ink-to-pencil write each consume one `seq` and emit one `cellSet` (INV-2), and the same-value no-op still fires, now possibly changing `p`. A pencil fill moves `firstFillAt` like any fill. The field is additive and optional (section 14): a client that ignores it renders the letter as ink, wrong in style and right in content.

**Hand.** A `cellSet` whose written value is handwritten carries `"hand"`, the text its `placeLetter` carried (D54); a typed letter and every clear carry no `hand` key. **A hand belongs to one write.** The event sets the cell's `h` (section 4) from the command, so a write without a hand takes away the one that was there, the same letter typed again by the same person included, and a clear takes it away with the letter. Another letter with the same hand is a reading put right, and is an ordinary write. Everything above holds unchanged: one `seq` and one `cellSet` for each, and a hand is no change of value, so it keeps a standing mark and leaves an open vote open (section 10). The engine carries the text and never looks inside it (INV-9). Additive and optional (section 14): a client that ignores it shows the printed letter.

**First-fill timing on the delta path.** The single `cellSet` that establishes the first fill, the one whose `placeLetter` moves `firstFillAt` from null to its value, MUST carry an additional `firstFillAt` field, the same server timestamp section 4's board payload reports:

```json
{
  "type": "cellSet",
  "seq": 8,
  "cell": 0,
  "value": "A",
  "by": "<userId>",
  "commandId": "<origin>",
  "at": "2026-07-07T19:02:11Z",
  "firstFillAt": "2026-07-07T19:02:11Z"
}
```

It appears on exactly that one event and on no other `cellSet`: a later fill, an overwrite, a clear, or a no-op never carries it, matching the reducer's set-once rule (section 4). Its purpose is that a client already connected at the moment of the first fill starts the shared game timer (DESIGN.md section 2) from the delta, rather than waiting for its next snapshot. The field is additive and optional on the wire (section 14): a client that ignores it loses nothing, because the timer origin still arrives in every subsequent snapshot's `board.firstFillAt`. Because it rides the sequenced `cellSet`, it inherits section 7 ordering: it is applied under the same `seq == lastApplied + 1` gate, so a stale or redelivered frame never re-applies it, and a client sets its timer origin exactly once and never moves it. Reconnect is unchanged: the snapshot stays authoritative for `firstFillAt`, where this field is redundant.

**A full board that is wrong.** A `cellSet` that leaves the board full in a game that goes on carries `"fullButWrong": true`, because the comparison of section 10 has just failed: the last letter wrong, a full board changed and still wrong, and the same letter typed again on one. No other `cellSet` carries the key, and it is never `false`. Above all, the letter that makes the board right does not: that letter is sent before its `gameCompleted`, which waits for the finish to be written down, so without the field nobody could tell the two apart in between. A snapshot needs no such field, since a full board in an `ongoing` game is a wrong one. The field tells nobody more than they knew (INV-6): a right board ends the game, so a full board that does not end it is a wrong one, and the field only says so at once. It names no square, counts none, and is the same for everybody in the room. Additive and optional (section 14): a client that ignores it loses only the chance to say so, and one that hears nothing, from an older server, says nothing. `vectors/full-board/sent.json` pins which `cellSet` carries it.

`gameCompleted`:

```json
{
  "type": "gameCompleted",
  "seq": 900,
  "at": "2026-07-07T19:40:03Z",
  "stats": {
    "solveTimeSeconds": 2272,
    "activeSolveSeconds": 2272,
    "sittingCount": 1,
    "totalEvents": 899,
    "participantCount": 4,
    "checkCount": 2
  }
}
```

`at` and `stats` are actor-supplied, not engine output. The reducer's completion result carries neither: `gameCompleted` at the next `seq` is all the engine emits (the completion vectors, section 13, pin no `stats`). The session adapter stamps `at` from the server clock and fills `stats` (`solveTimeSeconds` from the timestamps, `activeSolveSeconds` and `sittingCount` from the sittings partition over the game's cell events, section 4 and DESIGN.md D29, `totalEvents` and `participantCount` as section 4 defines) before broadcast. In the example the solve was one sitting, so `activeSolveSeconds` equals `solveTimeSeconds`.

`checkVoteOpened`, emitted for every accepted `checkPuzzle` (section 10) and broadcast to the whole room. It proposes a check: an attributed, timeboxed room vote instead of an immediate check.

```json
{
  "type": "checkVoteOpened",
  "seq": 740,
  "by": "<userId>",
  "electorate": ["<userId>", "<userId>", "<userId>"],
  "needed": 2,
  "expiresAt": "2026-07-07T19:32:10Z",
  "commandId": "<origin>",
  "at": "2026-07-07T19:31:40Z"
}
```

`by` is the proposer. `electorate` is the frozen ascending userId array of eligible voters, the host and solver members connected at the instant the proposal was accepted; it always includes `by`, and it never changes for the vote's life (a later join, disconnect, or role change moves nothing). Spectators are never electors. `needed` is `floor(electorate.length / 2) + 1`, the strict majority, carried so no client reimplements the arithmetic. `expiresAt` is the absolute ISO 8601 timeout, stamped by the session adapter from the server clock like `at`. `commandId` echoes the proposal, so the proposer clears its optimistic intent. The proposal is the proposer's own approval, so the vote opens with one approval already counted; on a solo electorate of one, `needed` is one and the vote passes at open (a `checkVoteClosed` and `puzzleChecked` follow immediately, same command processing).

`checkVoteCast`, emitted for every accepted `castCheckVote` (section 10) and broadcast to the whole room:

```json
{
  "type": "checkVoteCast",
  "seq": 741,
  "voteSeq": 740,
  "by": "<userId>",
  "approve": true,
  "commandId": "<origin>",
  "at": "2026-07-07T19:31:44Z"
}
```

`voteSeq` identifies the vote: it is the `seq` of that vote's `checkVoteOpened`. `by` is the voter. `approve` is the ballot, `true` for an approval and `false` for a rejection. Ballots are immutable and one per elector; the proposer never casts one (their proposal already approved). `commandId` echoes the ballot command. `at` is adapter-stamped.

`checkVoteClosed`, emitted once when a vote resolves and broadcast to the whole room:

```json
{
  "type": "checkVoteClosed",
  "seq": 742,
  "voteSeq": 740,
  "outcome": "passed",
  "at": "2026-07-07T19:31:44Z"
}
```

`voteSeq` names the vote (the `checkVoteOpened` `seq`). `outcome` is one of `passed`, `failed`, or `cancelled`. `reason` is absent when `passed`; it is `REJECTED` or `EXPIRED` when `failed`, and `GRID_BROKEN` or `TERMINAL` when `cancelled` (section 10). A `passed` close is immediately followed by one `puzzleChecked` at the next `seq`, the same command processing; a `failed` or `cancelled` close is followed by neither and changes no marks or count. `at` is adapter-stamped.

`puzzleChecked`, emitted only as the immediate successor of a `checkVoteClosed` whose `outcome` is `passed`, and broadcast to the whole room:

```json
{
  "type": "puzzleChecked",
  "seq": 743,
  "wrongCells": [3, 17, 44],
  "checkCount": 2,
  "by": "<userId>",
  "commandId": "<origin>",
  "at": "2026-07-07T19:31:44Z"
}
```

`wrongCells` lists, ascending, every playable cell whose value fails the comparator (section 10) at the moment the vote closes; cell indices only, never values or answers (INV-6). The check is computed against the board at close time, not at proposal time, and the section 10 lifecycle guarantees the board is full and imperfect at any pass, so `wrongCells` is never empty (a mutation that would make the board full and correct completes the game and cancels the vote first). `checkCount` is the game's total accepted checks including this one; it is permanent state, never reset. `by` is the proposer, the same id `checkVoteOpened` carried, and `commandId` still echoes the original `checkPuzzle`: the check is a fully attributed room act (D32 overturns the earlier wire neutrality). `at` is stamped by the session adapter from the server clock, like `gameCompleted`'s.

`gameAbandoned`:

```json
{ "type": "gameAbandoned", "seq": 641, "at": "...", "by": "<userId>" }
```

**Ephemeral notices.** No `seq`.

- `welcome`, `sync` (`{"type":"sync","board":{...}}`)
- `playerConnected {userId, displayName, avatarUrl, color, role}` and `playerDisconnected {userId}`. `avatarUrl` is the same opaque nullable field as the participant carries (section 4). `color` is assigned against the room's full membership at emission, the same room-aware rule as the section 4 participants (DESIGN.md D28), so the notice and the board payload agree for one room. It also comes about somebody who is here already, when they have chosen another colour (section 12g): a client replaces the person it has, and MUST NOT take that one for an arrival. A screen seat's sockets never cause either (section 12b).
- `cursor {userId, cell, direction}`
- `reaction {userId, emoji, cell, count?}`: relayed to the other connections on a valid `react`, never echoed to the sender (like `cursor`). `count` is present only when above 1. A reaction never appears in a `welcome` or `sync` `board` snapshot (there is no `board.reactions`); the session's record of it for the replay is off the wire (section 9, D34). Semantics in section 9.
- `flare {userId, cell, direction}`: relayed to the other connections on an accepted `flare`, screen seats included, never echoed to the sending connection (like `cursor` and `reaction`). Never in a `welcome` or `sync` snapshot and never recorded. Semantics in section 9.
- `asked {by, clue, askedAt, wasFilled}`: somebody asked the person on this connection about one clue (section 12h). `by` is the asker's user id, `clue` is `{number, direction}`, and `wasFilled` is whether the clue was filled in when it was asked about, `false` when absent. Sent to every connection of the person asked and to no other: not the asker's, not anyone else's, never a screen seat's. Never in a `welcome` or `sync` snapshot and never recorded, so an app that connects later reads its asks over REST.
- `playback {rev, touchRev, fp, row, state, by, word?, via, nonce}`: the room's replay moved (section 9a). Sent to every connection of the room, the sender's included, so the sender sees its own `nonce` come back. Ordered by `rev`, not `seq`.
- `screens {count}`: the announced number of connected screen seats with the play-log entitlement changed; `count` is the new `board.screens` (section 12b: a rise is sent at once, a fall after a short settle). Sent to every connection of the room, seats included.
- `screenOptions {openClues, joinCode, inviteCode?}`: a member changed what the room's TV shows on demand (section 9b); the fields are the new `board.screenOptions`. Sent to every connection of the room, the sender's and seats included. Applied as it arrives, with no ordering number.
- `kicked {reason}`, followed by close `1008`.
- `error {code, message, fatal, commandId?}`

## 7. Ordering, delivery, reconnect

- Per connection, sequenced events arrive in strictly ascending `seq`. A client applies an event iff `event.seq == lastApplied + 1`.
- **Gap** (`event.seq > lastApplied + 1`): send `requestSync`. Do not buffer or guess; apply the `sync` snapshot wholesale, then resume applying events.
- **Unasked.** The server may send a `sync` nobody requested, when what a snapshot holds has changed with no event to say so. Apply it as any other. Today that is when the hands (section 4) of somebody whose account has gone are taken out of the room.
- **Stale** (`event.seq <= lastApplied`): discard.
- A `playback` notice carries `rev`, not `seq`, and is ordered by it alone (section 9a): it never causes a gap or a `requestSync`.
- **Reconnect backoff**: delays of 0, 1, 2, 4, 8, 16, then 30 seconds, capped at 30, each with full jitter. Reset the schedule after a connection survives 30 seconds. (The two v3 documents disagreed on the cap, 16 vs 30; 30 is chosen here.)
- On reconnect: a fresh `hello`; the server replies `welcome` with a full snapshot. The client replaces all sequenced state, re-renders, and runs snapshot reconciliation (section 8) against `welcome.board.recentCommandIds`, the same procedure as `sync`, not a weaker one. Re-sending is safe only for commands still within the recent-command window (section 8).
- **Crash rollback rule.** After a session-service crash, the snapshot's `seq` MAY be lower than the client's `lastApplied` (bounded loss; DESIGN.md D14 and INV-5). The client MUST accept the snapshot and roll back, running snapshot reconciliation (section 8): re-send pending commands still within the window, drop those aged out. It MUST NOT refuse or "wait out" the lower seq.
- **Connection states (client).** A client tracks one of three connection states, named here so the two client stores cannot drift (asserted by the client-store vectors, section 13): `live` (applying events in order), `resyncing` (a gap was seen and `requestSync` sent; the next full snapshot is applied wholesale and sequenced events are ignored until it arrives), and `reconnecting` (the socket closed after a fatal error or transport drop; backoff runs and the reconnect `welcome` snapshot reconciles). These name the behaviors above; they add no wire message.
- **Reconnect presentation grace.** Chrome for the non-live pair (`resyncing`, `reconnecting`) is withheld until the state has held continuously for 2 s, and it clears the instant the connection recovers; a bounce between the two non-live states shares one window, `connecting` is never gated, and input is never gated by presentation. Rationale: the deploy edge recycles healthy sockets and heals in about 200 ms, and that must pass invisibly. This is presentation only, no wire message; the constant is byte-twinned on all three clients (`RECONNECT_OVERLAY_GRACE_MS = 2000`) (#335, #336, #337).

## 8. Optimistic UI and conflict visibility (client requirements)

- Maintain an overlay, `commandId -> {cell, value, pencil, hand}`, for sent-but-unconfirmed mutations, so an optimistic pencil letter renders as pencil and a handwritten one in its hand before its echo, and a pending command re-sent by snapshot reconciliation keeps its `pencil` and its `hand`. Render the overlay on top of sequenced state (DESIGN.md INV-10).
- On a `cellSet` carrying your `commandId`: delete that overlay entry.
- On a non-fatal `error` carrying your `commandId`: delete that overlay entry and surface the rejection. The command was not applied and produced no `seq` (so it triggers no gap); it MUST NOT be re-sent on a later snapshot. Without this rule a rejected optimistic letter (e.g. a `placeLetter` that raced a `gameCompleted` into `GAME_NOT_ONGOING`, or one refused by `ROLE_FORBIDDEN`/`RATE_LIMITED`) would mask the cell's true value forever, since no echo and no gap ever arrive to clear it.
- If several pending entries target one cell, render the most recently sent.
- On a `cellSet` from another user for a cell where you currently render a **non-null** value (sequenced or overlay) that the event changes, whether to a different letter, to `null` (a clear), or to the same letter in the other style (pencil to ink, or ink to pencil; D33), apply it, and flash the cell in the writer's color for roughly 300 ms. The trigger is a change to *your currently-rendered non-null* value or its pencil state, not the incoming value, so an erase of your letter is never silent (D02) and neither is a friend inking your guess; filling a cell you render as empty does not flash, and a write that changes neither the letter nor its style does not flash. A hand that comes, goes or changes with the letter and its pencil state as they were does not flash either (D54): what the square says is the same. This is the entire conflict UX. Nothing is rejected, and nothing may change silently.
- **Snapshot reconciliation**, used identically for every full snapshot (`welcome`, `sync`, and a crash-rollback snapshot) so the paths cannot drift: clear the overlay, then for each still-pending command, if its `commandId` is in the snapshot's `recentCommandIds` it is confirmed: drop it; otherwise, if the command is still within the recent-command window (K; DESIGN.md section 15), re-add its overlay entry **and re-send it** (MUST after a gap or reconnect, not MAY); if it has aged out of the window, drop it rather than re-send, because re-applying it could regress a value that superseded it. Duplicates are dropped by `commandId`. This stops an overlay entry whose echo was lost in a gap or disconnect from becoming immortal and masking a later write to that cell. Then re-render.
- **Nothing is sent before the welcome.** From the moment a socket is lost until the next `welcome`, a client sends its `hello` and nothing a person does, whether or not the new socket is open. A mutation made meanwhile joins the overlay and shows at once, and the reconciliation above sends what is still pending, oldest first. So a correction never reaches the server ahead of the older write it corrects, which would then be applied last and stand, with the correction's own re-send dropped as a duplicate. Anything else asked for meanwhile (a check, a ballot, a reaction, a call) is not kept, but for the cursor's newest position, which follows the welcome (section 9).
- **Age against K, proposal (not settled).** The rule above re-sends a pending command that is still within the window K and drops it once it has aged out, but it does not fix how a client measures a pending command's age against K. The unit is unspecified: a send-`seq` delta, an applied-command count, or wall-clock time are all candidates. Proposal: measure by `seq` delta, since the server's K counts applied commands and every accepted command consumes exactly one `seq` (section 6). A pending command has aged out when a reconciling snapshot's `board.seq` exceeds the `seq` the client had applied when it sent the command by more than K (a conservative bound, since terminal events also consume `seq`). The client-store vectors (section 13) supply `agedOut` as case input rather than deriving it, so they pin the outcome (aged-out drops, live re-sends) without committing to a measure; until this closes (DESIGN.md section 15, by M2) implementations MUST NOT diverge on the measure.

## 9. Presence, heartbeat, cursors, reactions, flares

- Clients send `heartbeat` every 15 s. The server broadcasts `playerDisconnected` after 45 s with no inbound frame of any type (heartbeat or command), or on socket close; any received frame resets the liveness timer, so an actively typing client never flaps to disconnected.
- `playerConnected` and `playerDisconnected` key on the user's first and last socket, not on each socket. A user is connected while they hold at least one socket, so with several open tabs a second socket announces nothing and closing it disconnects nothing while another socket holds them live; `playerConnected` fires on the 0-to-1 transition and `playerDisconnected` on the 1-to-0. The connecting socket learns the full participant list in its own `welcome`, so it is never sent its own `playerConnected`.
- A screen seat (section 12b) heartbeats and is timed out by the same 45 s rule, but it is not a participant: its sockets never cause `playerConnected` or `playerDisconnected`, and it has no cursor.
- `moveCursor` at most 10 per second per client; the server MAY drop excess silently.
- On a valid `moveCursor` the server relays a `cursor` notice to the other connections and does not echo it to the sender, which already knows its own cursor. It records the position as that user's current cursor, so the next snapshot's `board.cursors` carries it, and it clears that cursor when the user's last socket closes, so a `playerDisconnected` and the following snapshot agree the departed user has no cursor.
- A `moveCursor` whose `cell` is out of range or a black square is dropped silently, with no error: presence is best-effort, and `INVALID_CELL` (section 11) is a mutation-only mapping. `moveCursor` is role `any` (section 5); a spectator's cursor is suppressed client-side by default, not filtered by the server.
- Presence and cursor state are best-effort: never sequenced, and nothing here is restored from storage. The board payload carries the current view at snapshot time. The session writes down when each member was in the room (DESIGN.md D41), off the wire: no frame and no route carries it.
- Because cursors live only in the session's memory, a redeploy forgets them. A client that has a cursor therefore re-sends it as `moveCursor` right after every `welcome`, without waiting for the user to move, so a person who sits still through a reconnect is placed again on every other screen. While `reconnecting` (section 7) it sends no `moveCursor` (the socket may be open but not yet past its `hello`), and the re-send carries the newest position. A spectator re-sends nothing. This is client behavior over the existing frames; the wire is unchanged.

**Reactions.** `react` is the presence-family sibling of `moveCursor`, and the same best-effort rules govern it.

- `react` is role `any` (section 5), spectators included by design: friends watching a solve get to cheer. `emoji` MUST be exactly one RGI emoji grapheme, matching `/^\p{RGI_Emoji}$/v` (Unicode `RGI_Emoji`, one well-formed emoji) within the existing shape bound of a non-empty string at most 32 UTF-8 bytes, and `cell` is valid iff it is in range and not a black square. Any violation, an `emoji` that is not one RGI emoji grapheme or overruns the byte bound, or an out-of-range or black-square `cell`, is dropped silently with no error, exactly as `moveCursor` is: presence is best-effort, and `INVALID_CELL` (section 11) stays a mutation-only mapping. There is no curated catalog: the gate is this emoji rule, not a membership list, so any emoji is sendable and a user's personal set (section 12) only chooses which five their client offers.
- `react` is rate-limited at most 5 per second per client; the server MAY drop excess silently.
- `react` is legal in any game status, including `completed` and `abandoned`. It mutates nothing, so a terminal state does not gate it the way it gates `placeLetter` (which then draws `GAME_NOT_ONGOING`, section 10); reactions on the finished grid after completion are intended, and the connection already stays open for the post-game screen.
- On a valid `react` the server relays a `reaction` notice to the other connections and does not echo it to the sender, the same fan-out as `cursor`. A reaction never appears in a `welcome` or `sync` `board` snapshot (there is no `board.reactions`, unlike `board.cursors`): on the wire it is fan-out, then gone. The session also records it for the replay (below), off the wire and best-effort.
- **Count.** `react` MAY carry `count`, a whole number from 1 to 20: how many stickers this one frame stands for. Absent means 1. A `count` that is present and not an integer is a malformed frame, as a mistyped `cell` is; an integer outside 1 to 20 drops the `react` silently, like a bad emoji. The 5-per-second limit counts frames, not stickers, so a held reaction streams up to 100 stickers a second while the wire carries five small frames. The relayed `reaction` carries `count` only when it is above 1, so a one-sticker reaction is byte-identical to one sent before `count` existed, and a receiver reads an absent `count` as 1. `count` is legal in any status; clients offer more than one only on a completed game (the finish spam, below). Additive (section 14): an older client ignores the field and draws one sticker. `vectors/reactions/count.json` pins the gate and the relay.
- **Recorded for the replay (D34).** The session records each relayed reaction into the game's reaction log, so the endgame replay can play it back at its moment (section 12, `GET /games/{id}/keystrokes`). A record is the sender's `userId`, `emoji`, `cell` and `count`, `afterSeq`, the last `seq` the game had applied when the reaction was relayed, and `at`, the server clock. `afterSeq` places the reaction exactly on the replay: after that keystroke and before the next, with no `seq` of its own. Spectators' reactions are recorded too. The shaping is part of the contract, pinned by `vectors/reactions/record.json`:
  1. **The window.** Recorded while the game is `ongoing`, and while it is `completed` for 10 minutes after `completedAt` (`at < completedAt + 600 s`). Never in an `abandoned` game, and never while `board.playback.state` is `playing`: a room watching its replay together reacts to the replay, which is not a new moment of the game.
  2. **Coalescing.** A reaction joins the open record of the same user, emoji, cell and `afterSeq` when that record opened less than 1 s before it, adding its `count`; otherwise it opens a new record at its own `at`. A record closes 1 s after it opens and is written once, never updated. So a held finish spam becomes one record a second per person and square.
  3. **Caps.** A game holds at most 2,000 records and one person at most 300 in one game, counted across the game's whole life. A reaction that would open a record past either cap is not recorded; one that joins a record already open still adds its `count`, since it opens none. No tally is kept of what a cap turned away.
  Recording never changes what is relayed. A record is written in its own write, after and apart from the letters' (DESIGN.md section 6), and one lost to a fault or a crash before it is written is simply gone (best-effort, D24 as amended by D34). Rooms finished before recording shipped have no records and replay without reactions.
- The default reaction set is exactly these five graphemes, in slot order: 🔥 (U+1F525), 🤔 (U+1F914), 🐐 (U+1F410), 💀 (U+1F480), 😭 (U+1F62D). The Phase 7 fixed set (🎉 U+1F389, 🤔 U+1F914, 👀 U+1F440, 💀 U+1F480, 🫡 U+1FAE1) is retired: these five are the default personal set that replaces it. Each user configures their own five, account-synced (section 12, `GET`/`PATCH /me`); a null personal set means these five defaults.
- **Grapheme on the wire; receive-any, send-gated.** The wire carries the emoji grapheme itself, never a symbolic token. The reaction set is server-defined and MAY widen, or later become per-user, WITHOUT a protocol version bump (section 14). A client MUST render or ignore any well-formed `reaction.emoji` it receives, and MUST NOT reject a reaction whose emoji is outside its own send set; only sending is gated by the set. Decoders enforce shape only, a non-empty string of at most 32 UTF-8 bytes, and never set membership, which is session-service policy.
- **Client render guidance (non-normative).** A reaction renders as a transient sticker at its `cell` for roughly 5 seconds, then fades. Repeated sends of the same emoji from one user coalesce client-side rather than stacking sprites. A `reaction` with a `count` above 1 renders as a burst: that many small copies rising from the square in a short fountain that clears the board within about 1.5 s, so a spam never buries the grid; under reduced motion it is one sticker with a running count instead. **The finish spam:** on a completed board, a tap on a reaction sends one sticker as before, and pressing and holding it streams one `react` about every 210 ms (just under the 5-per-second limit, so timer jitter never trips it) whose `count` ramps with the hold: 1, 2, 2, 3, 5, 8, 11, 17, then 20 for as long as the hold lasts (frame `i` sends `min(20, round(1.5^i))`), so a long hold reaches nearly 100 stickers a second in under two seconds. Before completion a hold never carries a `count` above 1. **In the replay:** a recorded reaction plays on its cell when the replay clock reaches its `atSeconds`, as live, its lifetime scaled by the replay's speed; one with a `count` above 1 is one sticker with the count. Reactions the clock jumps past (a scrub, a step, fast-forward) are skipped, never queued and played late. The curtain call plays after the end row. Under reduced motion the replay draws no stickers and marks the log's rows that drew reactions instead. A client binds the `!` and `?` send accelerators to slots 1 and 2 of the sender's personal set (section 12), firing whatever occupies those slots rather than a fixed emoji (by default 🔥 and 🤔). A handful of the longest multi-person ZWJ sequences exceed the 32-UTF-8-byte shape bound and so are not sendable; widening the bound later is additive (section 14).

**Flares.** `flare` is a player calling the room over to discuss one clue. It is the third presence-family message, beside `moveCursor` and `react`, and the same best-effort rules govern it. It points at a square and a direction and moves no one: no cursor changes because of it, the sender's included.

```json
{ "type": "flare", "cell": 17, "direction": "across" }
```

- `cell` and `direction` have the shapes `moveCursor` gives them (sections 3, 5). A `cell` that is not an integer, or a `direction` that is not exactly `across` or `down` (ASCII, INV-1; `Across` included), makes a malformed frame, section 11's drop-and-log, exactly as for `moveCursor`. Unknown fields are ignored (section 3) and never relayed.
- No `seq`, no `commandId`, no error reply. Every well-formed `flare` that breaks a rule below is dropped silently and changes nothing, like a `moveCursor` on a black square: `INVALID_CELL`, `ROLE_FORBIDDEN` and `GAME_NOT_ONGOING` (section 11) stay mutation-only mappings. The rules: `cell` in range and not a black square; the sender a host or a solver, since a spectator has no cursor to point at; the game `ongoing`. A screen seat's `flare` is dropped by the seat gate (section 12b).
- **The limit.** At most one relayed `flare` per user in any 5 seconds, counted across all of that user's connections: the session holds every socket of a game in one actor, so it keys the window on the user, and a second tab buys nothing. A `flare` passes when the user's last relayed one was at least 5,000 ms before it; excess is dropped silently. A dropped `flare`, for any reason, never starts or extends the window. The window lives in the actor's memory, so passivation or a restart forgets it.
- On an accepted `flare` the server sends `flare {userId, cell, direction}` to every other connection of the room, the sender's other connections and every screen seat included, and does not echo it to the sending connection: the same fan-out as `cursor` and `reaction`. `userId` is the sender; `cell` and `direction` are the frame's.

```json
{ "type": "flare", "userId": "<userId>", "cell": 17, "direction": "across" }
```

- It mutates nothing. It does not move or record the sender's cursor, so `board.cursors` is unchanged by it; the `cell` is wherever the sender pointed and the session never compares it with their cursor.
- It is fan-out, then gone. A flare never appears in a `welcome` or `sync` `board` snapshot (there is no `board.flares`), so a screen that connects or resyncs while a flare shows never sees it; that is accepted. Unlike a reaction it is not recorded for the replay: a flare is a call to the living room, and replaying a call nobody can answer would be noise.
- It carries no letters and nothing about the solution (INV-6). A receiver finds the word from `cell` and `direction` with the puzzle it already holds, as it does for a cursor. A receiver ignores a `flare` whose `cell` is not a playable square of that puzzle.
- How a device shows a flare (how long, the marks, the line that offers to go there, the TV) is `design/solve/FLARE.md`, not the wire's. `vectors/flare/relay.json` pins the session's gate, the limit and the fan-out; `vectors/flare/receive.json` pins the notice's shape for every decoder.

## 9a. Room playback

After a game completes, its members can watch the play back together: one press moves every screen in the room. The room's place in that replay is one small piece of server state per game, sequenced by the session, carried in every snapshot, and moved by one presence-family command. It holds no time, no speed and no schedule (`design/post-game/ENDGAME.md` ruling 7): "playing from row 14" is the whole instruction, and each screen plays the rows after 14 at its own pace.

**Rows and the fingerprint.** `row` is an index into the rows of the play's log, the rows `vectors/endgame/log-rows.json` pins: built from the bodies of `GET /games/{id}/keystrokes` and `GET /games/{id}/picks` alone, the end row included. `fp` is that file's fingerprint of those rows, `<n>-<hash>` with `n` the row count, so a valid `row` is `0` to `n - 1`. A platform that folds or hides rows in its presentation maps its own rows to these; the wire only ever speaks the shared index.

**The state.** `board.playback` (section 4) is `null` or:

```json
{ "rev": 7, "touchRev": 5, "fp": "212-4be1a09c", "row": 14, "state": "playing", "by": "<userId>" }
```

- `rev`: a positive integer, per game actor, `1` on the first accepted change and `+1` on each one after. It orders `playback` notices and is independent of `seq`.
- `touchRev`: the `rev` of the last accepted `press`, `scrub` or `release`, the touch the room is playing out. Cues move `rev` and leave it alone, so `touchRev <= rev`.
- `fp`: the fingerprint the room is anchored to. `row`: an index into its rows. `state`: `playing` or `paused`.
- `by`: the member whose touch made this state. A cue (below) never changes it.
- `word`: the word `by` is showing on the room's screens, `{"dir": "across", "num": 14}`, a clue's direction and number. Absent when no word is shown, never `null`, and only ever on a `paused` state (below, "Showing a word").

It is `null` until a member first presses, so a fresh room rests every screen on the finished board. It lives in the actor's memory and is never persisted: passivation drops it, which is correct, since a room nobody has open has nobody to play for, and a restarted actor starts again from `null`.

**The command.** `movePlayback` (client to server, section 5):

```json
{ "type": "movePlayback", "fp": "212-4be1a09c", "row": 14, "state": "playing", "via": "press", "nonce": "<uuid>" }
```

A `cue` also carries `since`, the `rev` of the playback its sender is pacing: the last `rev` it applied (`lastRev`, below). A `paused` press may carry `word`, the word to show:

```json
{ "type": "movePlayback", "fp": "212-4be1a09c", "row": 14, "state": "paused", "via": "press", "word": { "dir": "across", "num": 14 }, "nonce": "<uuid>" }
```

A `cue` looks like this:

```json
{ "type": "movePlayback", "fp": "212-4be1a09c", "row": 19, "state": "playing", "via": "cue", "since": 7, "nonce": "<uuid>" }
```

It is in the presence family, like `moveCursor`: no `seq`, no `commandId`, no error reply. Every invalid or illegal `movePlayback` is dropped silently and changes nothing. `via` says what kind of touch it is:

| `via` | sent when |
| --- | --- |
| `press` | play, pause, a step, or "play from here for everyone" |
| `scrub` | an interim position under a finger dragging the log |
| `release` | the finger lifts: where the scrub ends |
| `cue` | the pacing device reached a pick's row or the end while playing |

**Who may send it.** A member connection whose member may drive, or a screen seat. A member may drive iff they were a member when the game completed: the gate of `GET /games/{id}/keystrokes` (section 12), since a member without the play log has no rows to point at. Host, solver and spectator alike: any role, as with reactions. A screen seat is a paired TV's connection; it has no user id, and its handshake, pairing and gate are section 12b. This section fixes only what a seat may do with `movePlayback`: send `cue`, and nothing else. Which seats count as connected for pacing is section 12b's: only those with the play-log entitlement, the seats `board.screens` counts, so `seatConnected` below is `board.screens > 0`.

**The step.** The session runs one pure function on each `movePlayback`, in the game's mailbox order so it can never run before the `gameCompleted` that makes it legal: `stepPlayback(prev, command, ctx)`, where `ctx` is the game's status, the sender (a member with its user id and whether it may drive, or a seat), whether any seat is connected, and the puzzle's words: the clue numbers of each direction. It accepts the command or drops it. A command is dropped when any of these holds:

1. The game is not `completed`. (So `board.playback` is `null` in every other status.)
2. A field is malformed. `fp` is a string matching `^[1-9][0-9]{0,8}-[0-9a-f]{8}$`; `row` is an integer with `0 <= row < n`, `n` the row count of the command's own `fp`; `state` is exactly `playing` or `paused`; `via` exactly one of the four; `nonce` a string matching `^[A-Za-z0-9_-]{1,64}$` (a UUIDv4 is the recommended form). Matching is exact and ASCII (INV-1): `Paused` is not `paused`. A `scrub` must carry `paused` (a finger on the log holds the play) and a `cue` must carry `playing` (a cue moves the row and nothing else). A `cue` must carry `since`, a positive integer; on a `press`, `scrub` or `release` `since` is ignored, whatever it holds. `word`, when present, is an object whose `dir` is exactly `across` or `down` and whose `num` is a positive integer, the two naming one of the puzzle's words, and it rides only a `press` with `paused`: on a `scrub`, a `release`, a `cue` or a `playing` press the whole command is dropped, unlike `since`, which is ignored where it does not belong. Unknown fields are ignored (section 3), inside `word` as outside it, and never reach the state.
3. The sender is a member who may not drive, or a seat sending anything but `cue`.
4. `playback` is `null` and `via` is not `press`. Only a press starts the room.
5. `via` is not `press` and `fp` differs from the room's `fp`. Only a press may re-anchor the room, which is how a fresh build recovers a room a stale one started.
6. `via` is `cue`, and any of: the room is `paused`; a seat is connected and the sender is not a seat; no seat is connected and the sender is not the member in `by`; `since` is below the room's `touchRev` (the cue paces a touch that has been replaced) or above its `rev` (a playback the sender cannot have seen); or `row` is not greater than the room's `row`.

An accepted `press`, `scrub` or `release` replaces the state whole, `{fp, row, state}` from the command, `word` from the command when it carries one, and `by` the sender: **last touch wins**. So a touch without `word` clears the word shown. An accepted `cue` moves `row` forward and keeps `fp`, `state`, `by`, `touchRev` and `word`. Either way `rev` becomes `prev.rev + 1`, or `1` from `null`, and a touch sets `touchRev` to that new `rev`. Every accepted command is a change for ordering, even one that repeats the current state: it takes a `rev` and its notice carries the sender's `nonce`. A dropped command takes no `rev`, so `rev` has no holes of its own making.

**Pacing.** Between touches every screen plays at its own pace, so screens drift; cues bound the drift. When a screen seat is connected the seat paces the room: it sends the cues, so a phone locking in a pocket never stops the TV. With no seat, the member in `by` paces. A cue only ever moves the room forward, and only within the touch it paces: a cue in flight when a member presses, scrubs or releases carries a `since` below the new `touchRev` and is dropped, so it can neither pull the room back nor throw it forward to where the pacer was before the touch. Cues do not invalidate each other: any `since` from `touchRev` to `rev` is current. With two seats connected, either seat's cue is accepted when it is ahead, so the room follows the seat furthest on and the other seat's cues behind it are dropped; seats never fight. What a following screen does with a cue is the follower's, pinned by `vectors/party/follow.json`; none of it is on the wire.

**Showing a word.** After a game completes, any member who may drive can show one word on the room's TV: a `paused` press carrying `word`, usually at the row the room is resting on. There is no other command for it. A screen opens the word and says who showed it. A member's phone, whether it is following the room, stepped out or watching alone, pauses as it would for any pause and says which word is up and who showed it; a phone is never opened to the word. Pressing play, a scrub, or Close (a `paused` press at the same row with no `word`) clears it. A word is up only while the room is paused and a cue is accepted only while it plays, so a shown word stops the pacing by construction. A press that shows the same word again takes a new `rev`, and a screen plays the word again. A screen that connects or reconnects while a word is up gets it from `board.playback`. A seat never shows a word: it sends nothing but cues. `word` names a clue by direction and number and carries no letters (INV-6). What each device does with a word is the follower's, pinned by `vectors/party/follow.json`.

**The notice.** On acceptance the session sends `playback` to every connection of the room, the sender's included:

```json
{ "type": "playback", "rev": 8, "touchRev": 8, "fp": "212-4be1a09c", "row": 14, "state": "playing", "by": "<userId>", "via": "press", "nonce": "<uuid>" }
```

It is the new state plus the command's `via` and `nonce`.

**What a client may assume, and nothing more.**

1. `playback` notices arrive in `rev` order on a socket. Apply one iff its `rev` is greater than `lastRev`, then set `lastRev` to it; discard it otherwise. A jump in `rev` is not a gap: there is nothing to replay, and the client never sends `requestSync` for it.
2. A `welcome` or `sync` sets `lastRev` to `board.playback.rev`, or `0` when `board.playback` is `null`, exactly as a snapshot replaces sequenced state. After a server restart `rev` starts over, and the reconnect snapshot is what resets it.
3. A sender's own notice comes back with its `nonce`. Until it does, the sender's screen has moved on its own (prediction); another member's newer `rev` overrides the prediction. Two tabs of one user tell their echoes apart by `nonce`.
4. Nothing is re-sent. A `movePlayback` is a touch, not a mutation: one made while offline is lost, and the screen returns to the snapshot's state. The server keeps no nonce window, and a duplicate is harmless under last touch wins.
5. The state is a row and a state. How long anything takes is the screen's.

**Rate limits.** Per socket: `scrub` at most 4 per second (a client sends at most one every 250 ms while dragging); `press`, `release` and `cue` share a separate bucket of 10 per second, so a burst of scrubs can never starve the release that makes it authoritative. Excess is dropped silently, as `moveCursor`'s is (section 9). A dropped press shows up to its sender as an echo that never comes.

`vectors/party/playback.json` pins `stepPlayback`: legality, every field rule, the senders, pacing, stale cues, `fp` anchoring, `rev` and `touchRev`, and the shown word. The rate limits are the session's, in front of the step, and are pinned by its tests. How a following screen behaves is pinned by `vectors/party/follow.json`; the screen seat is section 12b.

## 9b. Screen options

The room's TV can show two things on demand: the open clues, every clue that still has an empty square, and the join code, the room's QR and invite code for someone who arrives late. Any member turns either on or off from their phone, and every screen of the room follows. The two switches are one small piece of state per game, in the actor's memory, moved by one presence-family command, like playback (section 9a) and simpler: no ordering number, no nonce, no pacing.

**The state.** `board.screenOptions` (section 4):

```json
{ "openClues": false, "joinCode": true, "inviteCode": "K7M2QX9P" }
```

- `openClues`: the TV hands its screen to the open clues.
- `joinCode`: the TV shows the room's join QR and its code.
- `inviteCode`: the room's invite code (DESIGN.md section 7), present iff `joinCode` is `true`, absent otherwise and never `null`. It is how a TV that never saw the room's lobby draws the QR: a screen seat's game view carries the code only in the lobby (section 12b). The code is the join capability, so it travels only while a member has chosen to put it on the TV.

Both start `false`. The state lives in the actor's memory and is never persisted: passivation and a restart turn both off, which is correct, since a room nobody has open has nobody to show anything to. The options belong to the solve: while the game is not `ongoing`, a snapshot carries both `false` and no code, and every command is dropped.

**The command.** `setScreenOptions` (client to server, section 5):

```json
{ "type": "setScreenOptions", "openClues": true }
```

It carries `openClues`, `joinCode` or both, each a boolean. A flag left out keeps its value, so two members flipping different switches at the same moment never undo each other. It is in the presence family: no `seq`, no `commandId`, no error reply. Every invalid or illegal `setScreenOptions` is dropped silently and changes nothing.

**The step.** The session runs one pure function on each `setScreenOptions`, in the game's mailbox order: `stepScreenOptions(prev, command, ctx)`, where `prev` is the two flags, `ctx` is the game's status, the sender (a member with its user id, or a seat) and the room's invite code. It drops the command when any of these holds, checked in this order:

1. The game is not `ongoing`.
2. The command is malformed: not an object; an `openClues` or `joinCode` that is present and not exactly `true` or `false` (`"true"`, `1` and `null` included); or neither flag present. Unknown fields are ignored (section 3) and never reach the state.
3. The sender is a screen seat. A TV never writes; the seat gate (section 12b) drops the frame before the step, and the step drops it again.

Any member may send it: host, solver and spectator alike. An accepted command sets each flag it carries and keeps the other. Every accepted command is relayed, even one that changes nothing, so a phone that flipped a switch always hears the room's answer.

**The notice.** On acceptance the session sends `screenOptions` to every connection of the room, the sender's and every seat's included:

```json
{ "type": "screenOptions", "openClues": true, "joinCode": true, "inviteCode": "K7M2QX9P" }
```

It is the new `board.screenOptions`, `inviteCode` and all.

**What a client may assume.** Notices arrive in order on a socket; apply each as it comes. A `welcome` or `sync` replaces the state from `board.screenOptions`. A phone may show its own flip at once and send it; the next notice or snapshot is the room's answer and wins. Nothing is re-sent: a flip made while offline is lost, and the switch returns to the snapshot's state.

**Rate limit.** Per socket, at most 10 `setScreenOptions` a second; excess is dropped silently, as `moveCursor`'s is (section 9).

**What a screen does with them** is the screen's, not the wire's. On the web TV, open clues take the screen while the option is on, as a clue view with no board, each clue over its own row of squares holding the room's fill as it stands, and also through a stall, a minute with no letter, handing the board back on the first letter after it; the join code sits in the screen's list of people as one more place at the table. A TV never sends the command, and nothing a screen shows is ever written back.

`vectors/party/screen-options.json` pins `stepScreenOptions`: legality, every field rule, the senders, a flag left out, and when the invite code travels. The rate limit is the session's, in front of the step, and is pinned by its tests.

## 10. Completion and check

- The server tracks `filledCount`. After every accepted mutation, while `filledCount` equals the playable-cell count (including a same-value or corrective overwrite that does not change the count), the server MUST validate the whole board against the solution. The check is level-triggered, not edge-triggered: it MUST re-run on a same-count overwrite, so a full-but-wrong board corrected in place still completes. Pass: exactly one `gameCompleted`, persisted before broadcast. Fail: the mutation's `cellSet` says so with `fullButWrong` (section 6) and nothing else is emitted; play continues.
- After `gameCompleted` or `gameAbandoned`: `placeLetter`, `clearCell`, and `checkPuzzle` receive `GAME_NOT_ONGOING`. The connection stays open for the post-game screen. A terminal state is final: a second `abandon`, or a late completion attempt, is a no-op (INV-4).

**Room check vote.** The check is a deliberate, room-wide act, and it passes through an attributed majority vote (D32). A `checkPuzzle` proposes a check; the room votes; a passing vote is the accepted check, marking every incorrect entry for everyone without revealing answers. There is no private check and no immediate check.

- `checkPuzzle` is legal only while the game is ongoing, the grid is full (`filledCount` equals the playable-cell count), and no vote is already open; otherwise `GAME_NOT_ONGOING`, `GRID_NOT_FULL`, or `VOTE_PENDING` (section 5). One vote is open at a time per game. Because completion is level-triggered, a full and correct board is never ongoing, and the lifecycle below cancels a vote before any completing mutation, so an accepted check always finds at least one wrong cell.
- An accepted `checkPuzzle` consumes a `seq`, freezes the electorate, and broadcasts one `checkVoteOpened` (section 6). The **electorate** is the host and solver members connected at the instant the proposal is accepted, frozen for the vote's life: joins, disconnects, and role changes mid-vote change neither the electorate nor `needed`. Spectators are never electors, and the electorate always includes the proposer. The engine receives the frozen electorate as data on the command (INV-9); the session assembles it from live presence.
- **Majority is strict:** `needed` = `floor(E / 2) + 1` approvals, where `E` is the electorate size. The proposal is the proposer's approval, so approvals open at one; the proposer casting a ballot later is `ALREADY_VOTED`.
- `castCheckVote` casts one immutable ballot. Its gates, in order: role host or solver (`ROLE_FORBIDDEN`), game ongoing (`GAME_NOT_ONGOING`), an open vote whose `openedSeq` equals the command's `voteSeq` (`NO_VOTE_OPEN`, which also covers a stale `voteSeq` naming a vote that has closed), the sender in the frozen electorate (`NOT_ELECTOR`), and the sender not having voted (`ALREADY_VOTED`). An accepted ballot consumes a `seq` and broadcasts one `checkVoteCast`.
- **Resolution** is immediate at each event, never buffered to the bell. The vote passes the instant approvals reach `needed`, possibly at open itself (a solo electorate of one passes immediately). It fails the instant a majority becomes unreachable, `E - rejections < needed`. Otherwise it fails when the timebox expires. Silence is never approval.
- **The timebox** is `CHECK_VOTE_TTL_MS` = 30,000 ms, a session-owned constant. The wire carries the absolute `expiresAt`, stamped by the session adapter like `at`. When its timer fires the session feeds the engine an expiry input (the `expireCheckVote` actor tick in the vectors, section 13); an expiry with no vote open is a silent no-op, since the actor may race its own timer. On crash rehydrate the session closes an already-expired vote from the flushed state.
- **A passing vote is the accepted check.** The `checkVoteClosed` with `outcome` `passed` is immediately followed by one `puzzleChecked` at the next `seq` (section 6), computed against the board **at close time**, incrementing the permanent `checkCount`. `wrongCells` replaces any standing marks wholesale. A `failed` or `cancelled` vote increments nothing and marks nothing.
- **Cancellation** closes an open vote without a check when the board leaves the state a check needs. An accepted `clearCell` that empties a cell (the grid is no longer full) closes the vote `cancelled` with reason `GRID_BROKEN`, the `checkVoteClosed` emitted right after that cell's `cellSet`. An accepted mutation that completes the game closes the vote `cancelled` with reason `TERMINAL`, ordered `cellSet`, `checkVoteClosed`, `gameCompleted` (the terminal event stays last); an abandon mid-vote likewise closes it `cancelled` `TERMINAL` before `gameAbandoned`. Any other accepted mutation, an overwrite or a no-op that keeps the grid full, leaves the vote open: play continues during a vote.
- There is **no cooldown** after a failed or cancelled vote; a fresh `checkPuzzle` may open a new vote at once. Attribution and the one-open-vote rule self-limit spam, so no dedup window is imposed (a window would be a magic number, the same posture the check took before the vote).
- A mark stands until the cell's **value changes**: a `cellSet` that sets a different letter, or clears to null, removes that cell's mark; a same-value no-op keeps it, because the mark is still true. This is reducer semantics, identical in both ports and pinned by the `check` vectors (section 13).
- **Pencil counts as a letter** (D33). A pencilled cell is filled for `filledCount`, so a full grid of pencil letters is full for the check vote and for completion. A wrong pencil letter is marked like any wrong letter, so a room cannot hide doubt from a check it voted for. A same-letter style change (pencil to ink or back) is not a value change, so it keeps a standing mark and, keeping the grid full, leaves an open vote open. A full, correct board completes whether its letters are pencil or ink; the board keeps `p` after completion, and a client SHOULD render a completed board in ink (non-normative: a solved grid looks solved, the log keeps the record).
- At completion no mark stands: every marked cell was wrong, and passing the comparator required its value to change, which cleared the mark. Pinned by vectors.
- `checkCount` is permanent state: it never resets, it survives passivation in the snapshot, and it freezes into `stats.checkCount` at completion. Proposing, voting, and checking are not cell mutations and never make a user a `participantCount` participant. The check is now fully attributed on the wire (`checkVoteOpened.by`, each ballot's `by`, and `puzzleChecked.by`), so future scoring surfaces can tax it by author; the `check_events.user_id` persistence (DESIGN.md section 9) is unchanged, it is simply no longer a secret.
- Client guidance, non-normative: the vote is now the ceremony, so a client MAY drop the old confirm dialog before proposing in a multiplayer room; the proposal opens the vote and the room decides. In a solo room the vote auto-passes, so a solo client SHOULD keep a confirmation step before proposing, since there is no room to interpose. The vote UI (surfacing `checkVote`, its `needed`, tallies, and `expiresAt`) is deliberately left to later waves. Render `checkedWrongCells` in the check style; a cell with a pending optimistic overlay entry renders the overlay, not the mark.
- **Comparator, normative** (mirrored in vectors): a filled value passes for a cell iff, case-insensitively, it equals the cell's full solution string, or it equals the solution's first character. A solution string that no input can produce, `A/B` say, is right by its first character alone. No importer stores one of two answers any more (section 12, "A square with several right answers"); a cell stored before then keeps what it has.

**Either.** A square, or a group of squares, may be right in more than one way. The server's puzzle, and nothing else, may carry `either: [{cells, ways}]`. Each way holds one value for each of `cells`, in their order, and a group is right when one way passes the comparator in every one of its cells: all or nothing. A square with a list of answers is a group of one. No cell is in two groups, and `solution` holds the first way of each. `vectors/either/` pins what follows.

- **A board is right** when every group is right and every other cell passes. Completion is level-triggered as before.
- **In a group that is of no one way, Check marks the fewest cells that would make some way right.** On a tie the way listed first keeps its cells, so the marks are the same whoever asks and however often. A cell where the ways agree is never marked for being in the other way. Each group is settled apart from the rest.
- **A value counts for every way it passes in.** Where `S` is all of one way's square and the first letter of `STAR` in another, it stands for both, and only the group's other cells choose. A first letter is never read as proof of the way it happens to spell in full, or somebody who wrote `S` for `STAR` would find the rest of a right answer marked.
- **Credit** (`first-correct`, the titles, the play log) judges a value in its own cell: it is right when it is right there in some way, whatever the rest of the group holds then or at the end. The first whole answer of any way owns the cell, and changing one right answer for another moves nothing. A word is finished when one way of each group has all of the word's cells that are in it.
- **Nobody is told** that a cell has several ways (INV-6). It is not in `ClientPuzzle`, no message, error or count differs for it, and `wrongCells` says of such a cell what it says of any other. The answer to `POST /puzzles` does not say so either. After the game, the play log's `correct` is true of each right value, as it must be.

## 11. Errors

| code | fatal | meaning |
| --- | --- | --- |
| `UNAUTHORIZED` | yes | bad or missing token, an unknown or expired seat token, or the first frame was not `hello` |
| `NOT_PARTICIPANT` | yes | authenticated, but not a member of this game, or a seat paired to another game |
| `DENIED` | yes | on the game's denylist, or a revoked screen seat |
| `GAME_NOT_FOUND` | yes | unknown `gameId` |
| `PROTOCOL_VERSION_UNSUPPORTED` | yes | version outside {N, N-1} |
| `GAME_NOT_ONGOING` | no | mutation after a terminal state |
| `INVALID_CELL` | no | out of range, or a black square |
| `INVALID_VALUE` | no | fails `^[A-Z0-9]{1,10}$`, or a non-boolean `pencil` |
| `GRID_NOT_FULL` | no | `checkPuzzle` while a playable cell is empty |
| `VOTE_PENDING` | no | `checkPuzzle` while a check vote is already open |
| `NO_VOTE_OPEN` | no | `castCheckVote` with no matching open vote, or a stale `voteSeq` |
| `NOT_ELECTOR` | no | `castCheckVote` from a sender outside the frozen electorate |
| `ALREADY_VOTED` | no | `castCheckVote` from a sender who has already voted |
| `ROLE_FORBIDDEN` | no | a spectator or a screen seat sent a mutation |
| `RATE_LIMITED` | no | slow down |
| `UNKNOWN_TYPE` | no | unrecognized command type |
| `INTERNAL` | varies | server fault; `fatal:true` means reconnect |

Fatal errors are followed by close `1008`. Non-fatal errors include `commandId` when the offending command carried one; the client clears the matching overlay entry (section 8).

**Malformed frames after a successful handshake.** A frame that is not valid JSON, or a JSON object whose `type` is missing or not a string, has no `type` to key on and no code in the table above. The v1 posture is drop-and-log: the session service discards the frame, logs it, and sends nothing. This is distinct from an object with a recognizable but unsupported command `type`, which is the `UNKNOWN_TYPE` case (section 5) and does reply. A dedicated malformed-frame wire error was considered and deliberately not added for v1: the client cannot act on it, since the frame that would carry a `commandId` is the one that failed to parse, and drop-and-log keeps a garbled or hostile peer from steering server replies. (During the handshake itself, a non-`hello` or unparseable first frame is the fatal `UNAUTHORIZED` in section 2, not a drop.)

## 12. REST companion

The WebSocket carries gameplay only. Everything else is REST on the core API, bearer-authenticated with the same tokens. A screen seat's credential (`Authorization: Seat <token>`) is accepted only on the routes section 12b lists. Listed here so this document reads standalone; the API's own contract lives with the API.

| Route | Who | Behavior |
| --- | --- | --- |
| `POST /puzzles` | full account | ingest a puzzle document: a bare XWord Info JSON body (the legacy form), or the multi-format envelope `{format, document}` (below); returns the puzzle view (`201`), a duplicate-of-the-caller's-own view (`200` with `duplicate: true`; D23, below), or a named rejection (barred, diagramless, uniclue, over 25x25, degenerate/zero playable cells, unsolvable/non-enterable solution cell) |
| `GET /puzzles` | authenticated (own uploads) | the caller's library, newest first: puzzles they uploaded, and the current editions of those they made (section 12c), without withdrawn or replaced ones; per puzzle `{puzzleId, createdAt, rows, cols, features, title, author, mask}` (`title`/`author` are display metadata, null when absent; `mask` is the black-square silhouette, pattern only), no solution (INV-6); `limit` (default 50, max 100) + `createdAt`-cursor `before` pagination |
| `POST /games` | full account | `{puzzleId, name?}` creates a game (`PUZZLE_NOT_FOUND` also for an edition that was withdrawn or replaced, section 12c); `name` is an optional display label (trimmed, capped at 80 chars, absent/empty is unnamed); returns the game, its invite code, and the `name`; an optional `crewId` starts it for a crew (section 12d) |
| `GET /games` | any authenticated user, guests included | the caller's games (membership join), most-recently-active first within the page; per game `{gameId, name, role, createdAt, createdBy, memberCount, members, inviteCode, completedAt, abandonedAt, lastActivityAt, puzzle:{puzzleId, rows, cols, title, mask}}` (`puzzle.title` is display metadata, null when absent; `puzzle.mask` is the black-square silhouette, pattern only; `members` is the full membership as display identity, `inviteCode` the same member-only code the game view returns, both defined below; `completedAt` is the ISO completion time, null while ongoing and null for an abandoned game; `abandonedAt` is the ISO time a host ended the game, null unless it was abandoned; the two terminal timestamps are mutually exclusive, so a game reads as exactly one of ongoing (both null), completed (`completedAt` set), or ended (`abandonedAt` set), and a client shelves it on that; `lastActivityAt` is the ISO time of the game's newest board event, null for a game no one has played yet), no board (game_state is session-owned, DESIGN.md section 9); `limit` (default 50, max 100) + `createdAt`-cursor `before` pagination, with a server-computed `nextBefore` on the response |
| `POST /games/{id}/join` | any authenticated user, guests included | `{code}` creates membership: a new full account seats `solver` (play at once), a guest `spectator` (owner decision 2026-07-10); a non-demoting upsert, so an existing member keeps their role |
| `POST /games/join` | any authenticated user, guests included | `{code}` resolves the game by invite code alone (no `gameId`) and joins with the same seating as `/{id}/join` (full account `solver`, guest `spectator`); returns `{gameId, role, userId}` (the resolved `gameId` lets a code-only caller open the view and WS); a code matching no game is `GAME_NOT_FOUND` |
| `POST /games/{id}/role` | full-account member | self-upgrade `spectator` to `solver`; a guest is refused `FULL_ACCOUNT_REQUIRED` (joining as a solver requires a named account, DESIGN.md section 8) |
| `DELETE /games/{id}/members/{userId}` | host | kick: removes membership, writes the denylist, disconnects live sockets; the host MUST NOT target themselves (`403`) |
| `POST /games/{id}/abandon` | host | terminal state, executed via the session service |
| `DELETE /account` | authenticated (self) | delete the caller's own account: scrub PII, keep the id, have their hands (section 4, D54) taken out of every room and replay soon after, with the letters left in print, run host succession or auto-abandon per hosted game (DESIGN.md section 8) |
| `GET /games/{id}/colour` | member | the caller's colour in the room and the ones they may change to, `{slot, free}` (section 12g) |
| `PUT /games/{id}/colour` | member | `{slot}`: change it while the puzzle is being solved; the same answer, or `409` `COLOUR_TAKEN` or `GAME_ENDED` (section 12g) |
| `GET /me` | authenticated (self) | the caller's display identity `{userId, displayName, isAnonymous, avatarUrl, needsName, reactionSet, features, colour, phoneNotified}`; `displayName` is the app-DB value and MAY be null (the only place null crosses, so a client can detect a nameless account and onboard); `needsName` is the server-computed onboarding trigger `!isAnonymous && displayName === null` (the client holds no naming policy); `reactionSet` is the caller's five reaction emoji in slot order as a string array, or null for the default five (section 9); `features` names the features on for the caller, a string array, usually empty; `colour` is the slot they chose last, or null (section 12g); `phoneNotified` is whether a phone is registered for notifications (section 12d); works with zero games |
| `PATCH /me` | authenticated (self) | `{displayName?, reactionSet?}` updates the caller's profile; `displayName` the server NFC-normalizes, trims, collapses internal whitespace, validates (1-40 graphemes, no control/zero-width/bidi-override, INV-1 casing does NOT apply); `reactionSet` is null (reset to the default five) or an array of exactly five distinct entries, each one RGI emoji grapheme within 32 UTF-8 bytes (the section 9 send-gate rule); returns the canonical `{userId, displayName, isAnonymous, avatarUrl, needsName, reactionSet, features, colour}`; rejects `NAME_REQUIRED`/`NAME_TOO_LONG`/`NAME_INVALID` and `REACTION_SET_LENGTH`/`REACTION_SET_INVALID`/`REACTION_SET_DUPLICATE` (422), a malformed body `VALIDATION` (400); rate-limited per user |
| `GET /games/{id}` | member | the game view: solution-stripped puzzle, membership (each member `{userId, role, joinedAt, avatarUrl}`, `avatarUrl` the same opaque nullable field as section 4, with `displayName` and `color` once the game is over, below), session endpoint, the optional `name`, the `inviteCode` (members only, any role: every member joined via it), and the puzzle's display metadata `puzzleTitle` and `puzzleAuthor` (each `string \| null`, read from the `puzzles` row exactly as the list endpoints read them, never from the snapshot; display content for post-game surfaces such as the share card, not solution content, INV-6 untouched; additive per section 14, so an older server omits them and a client reads absence as null), and whether the game is over, `completedAt` and `abandonedAt`, as `GET /games` gives them (below) |
| `GET /games/{id}/pictures/{hash}` | member | a picture of the game's puzzle ("A picture on the board", below): the bytes, or `404 PICTURE_NOT_FOUND` |
| `GET /games/{id}/ending` | member, completed game only | what the game's puzzle ends with ("A picture on the board", below): `{art}`, its layers, with `strip` or `show` in their place where it has one, or `404 ENDING_NOT_FOUND` |
| `GET /games/{id}/analysis` | member, completed game only | the post-game analysis bundle: `{owners: {[cell]: userId}, momentum: {durationSeconds, samples[40]}, moments: {firstToFall, lastSquare, turningPoint}, sequence: [{cell, atSeconds}], titles: [{userId, title, evidence}], sittings: {count, spans: [{startSeconds, endSeconds}], wallSeconds}}`, the whole completed surface in one fetch. `owners` is the first-correct map (who FIRST placed the correct value in each cell; a rebus belongs to the first person to enter its whole answer, or, when nobody did, to the first accepted entry); `momentum` is the room's tempo (a 40-sample peak-normalized ribbon plus the solve's duration); `moments` are three named beats from timing alone (the opening, the closing, the turning point), each nullable; `sequence` is the ordered `{cell, atSeconds}[]`, ascending by `(at, seq)`, each cell and the relative second it first went correct, for the post-game solve replay (another projection of the same trace, no userId, the owner comes from `owners`); `titles` is the solver superlatives, ordered by ladder rank, at most one per solver and one per key (`title` a lowercase-kebab key from the pinned ladder, `evidence` the title's own count or null; a client MUST ignore an unknown key, which is how the ladder grows without client lockstep; empty when fewer than two solvers wrote, regardless of member count; `design/post-game/TITLES.md` pins the stat sheet, the gates, and the ladder. The wire carries the key only; the key's display LABEL (`saboteur` -> `"The saboteur"`) is shared normative ground in `vectors/analysis/title-labels.json`, so the web, iOS, and Android panels and the server-rendered share card all word one title identically, while the evidence/detail line under a label interpolates the solve's own stats and stays client-owned prose). **All trace-projection times are active seconds (DESIGN.md D29):** the projections run over the idle-collapsed event log (`solveTrace(collapseIdle(events), solution)`), where every gap of `SITTING_GAP_MS` (1,800,000 ms) or more between consecutive cell events, seq order, `>=` at the threshold, collapses to exactly zero, so `momentum.durationSeconds`, `momentum`'s axis, `moments`' `atSeconds`/`stallSeconds`/`breakSeconds`, and `sequence[].atSeconds` all measure concatenated active time; field names and shapes are unchanged, the bundle is self-consistent on one axis, and a game with no such gap is the identity mapping, byte-identical to the pre-D29 bundle (`vectors/analysis/sittings.json` pins the partition and the remap). `titles` re-based with the D29 fast-follow: `brokeStall` and the room's stall run on the same collapsed trace (the ribbon's turning point and the ice-breaker card always name the same person), while `span` and `burst` deliberately keep the raw wall-clock events (a collapsed burst window could straddle a seam); `marathoner` (present in every sitting, sitting count as evidence) joins the ladder at rank 8. `sittings` describes the partition itself: `count` sittings; `spans`, one per sitting on the same active axis, contiguous (`spans[k+1].startSeconds == spans[k].endSeconds`, first start 0, last end `momentum.durationSeconds`; a single sitting is one span `[0, durationSeconds]`; a sitting with no trace entry clamps to a zero-width span at the axis edge), for ribbon seam ticks; and `wallSeconds`, the wall-clock trace span the pre-D29 `durationSeconds` reported (equal to `durationSeconds` for a single-sitting game), for flavor copy only, never a competing stat. A client MUST tolerate the `sittings` field's absence (an older bundle) and degrade to rendering without seams. The Archive read model, computed on read from `cell_events` (now also selecting `at`, DESIGN.md section 7, section 9). userIds, cells, and numbers only, no solution content (INV-6); the client already holds the roster from the game view. This MUST stay off the `GET /games` list path, which keeps its cheap `MAX(at)` aggregate; this is a per-game, on-demand read. Gated to completed games (an ongoing game's trace leaks solving progress; an abandoned-game recap is deferred): a game that is not completed is `GAME_NOT_FOUND`, and a non-member is `NOT_PARTICIPANT`, the same gate as the game view. Replaces the unshipped `/attribution` |
| `GET /games/{id}/keystrokes` | member at completion, completed game only | the play log of a completed game, every keystroke with its letter: `{durationSeconds, events: [{cell, userId, value, atSeconds, correct, first, hand?}], rows: [{event, clues: [{number, direction}]}]}`. `events` is every `cell_events` row in `seq` order, and an event's index in the array is its identity; `value` is what was typed, null for an erasure; `atSeconds` is the solve clock, active seconds (DESIGN.md D29) from the first keystroke, unrounded and non-decreasing along the array (equal times are allowed; a keystroke whose clock reads earlier than the one before it takes that one's time, so a device can land keystrokes in array order as its clock passes each time); `correct` is the comparator's verdict on that keystroke, and `first` marks the entry that placed the square, whose `userId` owns it: its first correct entry, except that a rebus is placed by its first whole answer when anybody entered one, so an earlier first letter is `correct` and not `first`, and a word can finish before its rebus square is placed. `rows` has one entry per keystroke that finished a word (the first keystroke at which every square of the word stood correct), ascending by `event`, `clues` across before down; rows are sent so that no device derives them. `hand` is the letter as it was written (section 6, D54), additive and absent on a typed letter and an erasure. `durationSeconds` is the last keystroke's time, which is also the largest. The only payload that carries typed letters after the fact, and none is a solution value (INV-6): every `value` was typed by a member and broadcast when it was typed. Gated tighter than the analysis bundle: a game that is not completed is `GAME_NOT_FOUND`, and a non-member and a member who joined after completion are alike `NOT_PARTICIPANT`. One response, no pagination, private cache (`Cache-Control: private, no-cache`: no shared cache stores it, and a stored copy is revalidated, so the gate decides every read). `vectors/endgame/play-log.json` pins the projection; `design/post-game/ENDGAME.md` sections 4 and 7 hold the terms and the reasoning. An Archive read model, computed on read from `cell_events`; a completed game's log never changes (INV-4). The body also carries the game's recorded reactions (section 9, D34), `reactions`, additive (section 14) and absent when the game has none, which is every room finished before recording shipped: `[{afterEvent, atSeconds, userId, emoji, cell, count}]`, in playing order. `afterEvent` is the index in `events` of the last keystroke the game had applied when the reaction was made (the last keystroke with `seq` at most the record's `afterSeq`), or `-1` before the first keystroke. `atSeconds` is its place on the same solve clock: the record's wall-clock offset from that keystroke, added to the keystroke's `atSeconds` and clamped into the gap, never before the keystroke and never past the next one's `atSeconds`; a gap D29 collapses holds all its reactions at the seam, and a reaction before the first keystroke is at 0. Reactions after the last keystroke are the **curtain call**, played after the end row: their `afterEvent` is the last index, and their times run on from `durationSeconds`, each silence (from the last keystroke to the first of them, and from each to the next) kept as it was up to 2 s and shortened to 2 s past that. Playing order is `afterEvent`, then `atSeconds`, then the record's `at`. `count` is how many stickers the record stands for, at least 1, and `userId` may be that of someone whose account is deleted (DESIGN.md section 8). No letter (INV-6). Reactions are not rows: `logRows` (`vectors/endgame/log-rows.json`) never reads them, so the fingerprint and every room's playback position stay put as they arrive. They arrive for ten minutes after completion, so the response is not frozen until then: it carries an `ETag` that changes with each recorded reaction and with a hand that is gone, the private no-cache policy above makes a client revalidate, and a matching `If-None-Match` is answered `304`. `vectors/reactions/replay.json` pins the projection. A per-game, on-demand read that MUST stay off the `GET /games` list path. Additive per section 14 |
| `GET /games/{id}/picks` | member, completed game only | the moments a completed game's endgame stops on, with what to say about each, letter-free: `{pickerVersion, picks: [{slot, kind, tier, atSeconds, playFromSeconds, cells, sentences: [{key, args}], short: {key, args}}]}`. `picks` is in time order. `atSeconds` is the pick's place on the solve clock of `GET /games/{id}/keystrokes` and `playFromSeconds` where its lead-in starts, both unrounded seconds; `cells` are the squares to light, the first the one to look at. `sentences` are the pick's words, in order: `key` names a message in the device's copy catalog under `endgame.pick.`, and `args` maps each of that message's arguments to one typed value, an object with exactly one member named for its type: `{user: userId}`, `{clue: {number, direction}}`, `{duration: seconds}`, `{time: seconds}` on the solve clock, `{count: n}` (a whole number that selects the plural), `{number: n}` (a whole number that selects nothing). The server chooses the sentences; a device looks the key up and formats the values. It MUST NOT choose words from `slot` or `kind`, which are information for drawing and accessibility and may take values it has not seen, and it drops a pick whole when it does not know one of its keys or a value's type, or when an argument the message declares is missing. `pickerVersion` names the rule that chose the picks, as stored with them: a room's picks are chosen on the first read after completion and stored once, and every later read serves the stored picks with the version that chose them, so a later retune never changes them. `3` is the rule of `design/post-game/ENDGAME.md` section 5.8, two tiers of moment: a full moment, and a beat, one short line at its own moment that never stops or slows the play. `tier` is `"full"` or `"beat"`, and `short` is the pick's one-line short form, one sentence of the same shape; a beat's `sentences` are its short form alone. Both are additive (section 14): a pick stored before version 3 is sent as `"full"` with its first sentence as `short`, a client that predates them ignores both and reads every pick as a full one by its sentences, and a client MUST read a `tier` it does not know as `"full"` and ignore a `short` it cannot read. `2` is the rule of `design/post-game/ENDGAME.md` section 5, whose opening is the game's first letter, right or wrong (kind `first-letter`, one sentence, `opening.square`); `1` was the same rule with the opening on the first placement (kind `first-square`); `2` and `1` are still served for the rooms they chose; `0` was the opening and the finish only, computed on read, and is no longer served. A device MUST NOT branch on it. The move to `2` is expand and contract, and changes no field: the first word finished was only ever the opening's second sentence, `opening.word`, which the server now sends for no room, version 1's included; the key stays in `sentence-keys.json` marked `retired: true` and in every device's catalog and table until no shipped build reads it, and only then is it removed, in one contract step. `opening.square` keeps its name, arguments and wording, so an installed build renders the new opening unchanged. No letter and no formatted text (INV-6): user ids, squares, clues, seconds and whole numbers. Gated exactly as `GET /games/{id}/analysis`: a non-member is `NOT_PARTICIPANT`, a game that is not completed is `GAME_NOT_FOUND`; a member who joined after completion is served. Private cache (`Cache-Control: private, no-cache`). The body also carries the room's titles, `titles`, additive (section 14) and absent for a room whose picks were stored before titles: `{reveal: [{kind, userIds, atSeconds, cells, name, line}]}`. `reveal` holds up to five titles in playing order, the rarest last; a device plays them in the order sent. `userIds` are the people a title names, empty for a moment that is the whole room's. Every title is a `name`, its kind's one name, and a `line`, the counted fact said aloud: each a sentence of the same shape as a pick's, a key under `endgame.title.` in the device's catalog. Their values take the types above and one more: `{numeral: n}`, a whole number the device writes out, 0 to 9 as the word its catalog's `endgame.numeral` gives (a select on `d` and the digit) and 10 up as digits, and passes as a string. A `duration` and a `time` in a title read in rounded prose (`vectors/endgame/titles/durations.json`). A device reads titles exactly as it reads picks: it MUST NOT choose words from a `kind`, which may take values it has not seen, and it drops a title whose key or value type it does not know. Titles are chosen once with the picks and stored with them. No letter (INV-6): a title names a word only by its clue. The body also carries what everyone was like, `personalities`, additive (section 14): `[{userId, kind, name, line}]`, one for everyone who placed a square, in the order of each person's first square, `name` and `line` sentences of a title's shape under `personality.` in the device's catalog, with a title's value types. It is a list to read in the order sent and never by a count. It is empty when one person placed every square, and absent only from a server that predates it, or for a row a newer server stored. Personalities are chosen once and stored with the picks; a room whose row was stored before them is given them on its next read, which adds them and changes nothing else in the row, and a later change to the rules never changes a stored room. A `kind` is information and may take values a device has not seen: a device MUST NOT choose words from it, and it leaves out a person whose key or value type it does not know. A device shows none of them until the ceremony is over on the screen that plays it, a TV included, and says when the solve was only as `vectors/endgame/personalities/tonight.json` has it. Who placed which square is not repeated here: a device that lights a person's squares reads `owners` in `GET /games/{id}/analysis`, or the `first` keystrokes. The gate is the picks', so a member who joined after completion reads everyone's and has none. No letter (INV-6). `vectors/endgame/sentence-keys.json` lists every key with its arguments and their types, and marks a key the server sends no more `retired`, `sentences.json`, `opening-finish.json` and `picks/` pin the projection; `vectors/endgame/titles/` pins the titles and `titles/keys.json` lists their keys; `vectors/endgame/personalities/` pins the personalities the same way, by `design/post-game/PERSONALITIES.md`; `design/post-game/ENDGAME.md` sections 5.9, 6 and 7 hold the reasoning. A per-game, on-demand read that MUST stay off the `GET /games` list path. Additive per section 14 |
| `POST /games/{id}/share` | member, completed game only | mint (or return) the game's public share link; returns `{shareUrl, token, cardUrl}`. `cardUrl` is the address of its pictures (`card.png` below) with the number of the drawing already in it; a client adds `variant` and `ground`. An older server omits it, and `{shareUrl}/card.png` is the same picture. Idempotent: one active token per game, so a re-POST returns the existing token, not a second live link (the `share_tokens` partial unique index, DESIGN.md section 9). The `token` is an unguessable 256-bit URL-safe secret; `shareUrl` is `{share-origin}/s/{token}`, the `share-origin` the config-driven public host invite links use (`{invite-host}`), else the request origin. Gated exactly as `GET /games/{id}/analysis`: a non-member is `NOT_PARTICIPANT`, a game that is not completed is `GAME_NOT_FOUND`, so a link exists only once the input is frozen (INV-4). The token carries no solution content (INV-6). Additive per section 14 |
| `GET /s/{token}` | public | the completion share page: an HTML shell with OpenGraph tags for unfurlers (`og:title` the puzzle title with its fallbacks, `og:description` what everyone was like and nobody by name, `og:image` the picture below with its `1200x630` dimensions) and, for a person, the same record and sleeve, larger, with the title, the day, the time, everybody's name and what each was like as text. No script. The names are the ones the picture has always had, for the same readers, anyone with the link; the page asks not to be indexed. Built from the letter-free analysis bundle and picks, so it spoils nothing (INV-6, `design/post-game/SHARE.md`). An unknown, revoked, or malformed token all resolve to the SAME soft `404` shell, so the surface is no valid-vs-invalid oracle and never confirms token structure. Per-IP rate-limited like the invite unfurl. Additive per section 14 |
| `GET /s/{token}/card.png` | public | the server-drawn picture of the solve (`image/png`): the finished board as a sleeve, in the colours of whoever placed each square, with its record half out of it. Two whitelisted query params: `variant` (`og` default, `1200x630`, a link's preview; `portrait`, `1080x1920`, what every client sends; `page`, `1640x1040`, and `page-tall`, `1170x1680`, the share page's own, with no names on them) and `ground` (`light` default, or `dark`, where only what it lies on is dark). A client MUST take a picture's size from the picture. Any unrecognized value of either resolves to the SAME soft `404` as an unknown/revoked/malformed token, so the surface is no valid-vs-invalid oracle and names no bad param. Any other param is ignored: the page's own addresses carry `v`, the number of the drawing, so that a picture kept from an earlier one is not shown for a new one. Long-cached (`immutable`) for every combination. Pictures are drawn one at a time, and when too many are waiting the answer is `503` with `Retry-After`, never cached. Readable from any origin (`access-control-allow-origin: *`), with no credentials. Same per-IP rate limit as the shell; no letter enters it (INV-6). Additive per section 14 |
| `GET /{code}` (invite host) | public | the short invite link `{invite-host}/{code}`: an OpenGraph shell for unfurlers, a `302` to the game view for a browser; iOS claims it as a universal link (prose below) |
| `GET /g/{code}` | public | legacy invite unfurl: an HTML shell with OpenGraph tags for link unfurlers |
| `POST /games/{id}/asks` | host, solver | ask one person about one clue; always the same `204` (section 12h) |
| `GET /games/{id}/asks` | member | what waits for the caller in this room, and whether they muted it; section 12h |
| `PATCH /games/{id}/asks` | member, or somebody asked | `{notifications: "on" \| "muted"}`: the caller's own switch for this room; section 12h |
| `POST /games/{id}/asks/visited` | member | the caller has been on a clue they were asked about; section 12h |
| `POST /games/{id}/asks/join` | somebody asked | come into the room by an ask, while the puzzle is being solved; section 12h |
| `GET /asks` | authenticated (self) | every ask waiting for the caller, by room; section 12h |
| `POST /screens` | public (a TV) | start a pairing; returns `{pairingId, code, pollSecret, expiresAt}` (`201`); section 12b |
| `POST /screens/{pairingId}/poll` | public, with the `pollSecret` | `{pollSecret}`; `{status: "pending", expiresAt}` until a member redeems the code, then `{status: "paired", gameId, seatId, token, expiresAt}`, a fresh token on each poll until the seat is first used; section 12b |
| `POST /games/{id}/screens` | member | `{code}` binds the TV showing that code to this game as a screen seat; returns `{seatId, expiresAt}` (`201`); section 12b |
| `GET /games/{id}/screens` | member | the game's live screen seats, `{screens: [{seatId, pairedBy, createdAt, expiresAt}]}`; section 12b |
| `DELETE /games/{id}/screens/{seatId}` | member | disconnect a screen seat; idempotent `204`; section 12b |
| `DELETE /screens/self` | a screen seat (`Seat` credential) | the TV disconnects itself: `401 UNAUTHORIZED` for a malformed or unknown token, else `204`, a seat already revoked or expired included; section 12b |
| `GET /tv/{code}` (invite host) | public | where a system camera lands from a TV's QR: a static page that says to open the room and tap Show on a TV; the same page for every code, never a redemption; section 12b |

Puzzle views are typed `ClientPuzzle`, a type with no solution field, including none embedded in clue structures, so stripping is structural, not runtime (DESIGN.md INV-6).

**Clue markup (`runs`).** Vendor clues carry inline markup: an italicized cited work, a subscript in a formula, a bolded word. Crossy renders this as structured runs, never as raw HTML on the wire and never by stripping the markup away. A `Clue` therefore gains one optional additive field, `runs`, alongside its existing `text`:

```json
{
  "number": 17,
  "text": "See Rocky for one",
  "cellIndices": [34, 35, 36],
  "runs": [
    { "t": "See " },
    { "t": "Rocky", "s": ["i"] },
    { "t": " for one" }
  ]
}
```

A `run` is `{ "t": string, "s"?: Style[] }`, where `Style` is one of `"i"`, `"b"`, `"sub"`, `"sup"`. `text` stays the canonical plain projection, and `runs` is the same clue re-expressed as an ordered list of styled spans. The projection and the runs are derived from the vendor string at ingestion (DESIGN.md section 7), pinned by the conformance vectors (section 13, `clue-runs`), and normalized by these laws:

1. **Plain projection.** The concatenation of every run's `t`, in order, equals `text` exactly. A client that ignores `runs` and renders `text` shows the same characters a run-aware client shows unstyled.
2. **Omitted when unstyled.** `runs` is absent from the clue entirely when the whole clue is plain. It is never an all-plain `runs` array standing in for its own `text`.
3. **Minimal runs.** No run has an empty `t`. `s` is omitted rather than present-and-empty, and lists no duplicate style.
4. **Fixed style order.** Styles inside one `s` are ordered `"b"`, `"i"`, `"sub"`, `"sup"`, so a style set has exactly one serialization.
5. **Adjacent merge.** Adjacent runs with identical style sets are merged, so the run list is the shortest that expresses the styling.
6. **Normalized text.** `text` is the plain string after markup is parsed out, entities are decoded, Unicode whitespace is collapsed to single ASCII spaces, and the result is trimmed.
7. **Vocabulary.** `<i>` and `<em>` map to `"i"`; `<b>` and `<strong>` to `"b"`; `<sub>` to `"sub"`; `<sup>` to `"sup"`. Tag names match case-insensitively (ASCII-only, INV-1). Any other tag contributes no style, but its text content is kept. A `<br>` in any form (`<br>`, `<br/>`, `<BR>`) becomes a single space.
8. **Parse before decode.** Tags are recognized on the raw string before entities are decoded. An entity-escaped tag such as `&lt;i&gt;` is therefore literal visible text, never formatting, and a literal `3 < 4` is preserved (the `<` is not a tag start, so nothing is consumed).
9. **Nesting flattens.** Nested markup flattens to a style set: `<b><i>x</i></b>` yields one run with `s` `["b", "i"]`.
10. **Whitespace on the projection.** Whitespace collapse operates on the projection, across run boundaries. A collapsed run of whitespace carries the styles of its first whitespace character. A run left empty by collapse or by the outer trim is dropped (which can, by law 2, drop `runs` entirely if what remains is plain).
11. **Literals pass through.** Every literal character survives untouched, notably the leading `*` of the starred-clue convention (`*Like this clue's answer`).
12. **Malformed markup is forgiving and deterministic.** An unclosed whitelist tag styles through the end of the string. A stray closing tag with no matching opener is dropped. These are the only two malformed shapes, and both are pinned by vectors so the two ports cannot diverge.

The field is additive and follows expand/contract (section 14): it bumps no version. A client without `runs` support renders `text`, which remains the canonical plain projection (law 1), so it loses only the styling, never a character. A client MUST NOT parse markup out of `text`: `text` is already plain by law 6, and any markup a clue carries is expressed only through `runs`. `runs` carries no solution content (it restyles the same clue text, INV-6 untouched), so it lives on the shared clue shape and crosses to the client on `ClientPuzzle` like the rest of the clue.

The two list endpoints (`GET /games`, `GET /puzzles`) back the signed-in home. Both are cursor-paginated, never offset: a `limit` clamped to `[1, 100]` (default 50) and an optional `before`, an ISO 8601 `createdAt` the page filters strictly before (`created_at < before`). A present but unparseable `before` is `VALIDATION` (400). Both carry only INV-6-safe puzzle geometry (rows, cols) projected server-side, never the solution-bearing snapshot. Visibility is scoped to the caller: `GET /games` returns only games the caller is a member of (any role, guests included), and `GET /puzzles` returns only puzzles the caller uploaded or published from the Studio. `GET /games` reports completion through `completedAt`, the ISO time a game finished, null while it is ongoing and null for an abandoned game (which never completed, so it never stamped a completion time). `completedAt` is read from the session-owned `game_state.completed_at` under the core API's SELECT-only read grant on `game_state` (the planned read expand, DESIGN.md section 9); the grant is read only, so single-writer holds (INV-7 governs writes, not reads), and the API selects only that terminal timestamp, never the board. A game whose `game_state` row does not exist yet (created but never connected, so the actor has not materialized it) reads as ongoing, `completedAt` null, via a left join. A full lifecycle `status` enum (ongoing, completed, abandoned) that also distinguishes abandonment remains a later additive extension, landing with the Archive module's broader read models; `completedAt` is the one lifecycle fact the home needs today, and it never carries a solution (it is a bare timestamp, INV-6 untouched).

**Activity ordering and the pagination contract (`GET /games`).** The home wants its rooms in the order people last touched them, not the order they were created. `GET /games` therefore carries `lastActivityAt`, the ISO time of a game's newest board event, and orders each returned page by when the game was last touched, most recent first. The sort key is `COALESCE(lastActivityAt, createdAt)`: creating a room is its first activity, so a freshly created game with no events yet sorts by its `createdAt`, right where a room played at that same instant would sit (at the top of a fresh page, not banished below every played game). `lastActivityAt` is `MAX(cell_events.at)` for the game, read from the session-owned event log under the core API's SELECT-only read grant on `cell_events` (migration 0008, the next step of the planned read expand DESIGN.md section 9 records); the grant is read only, so single-writer holds (INV-7 governs writes, not reads), and the API selects only the aggregated timestamp, never a cell `value` or the board, so no solution content leaves the server (a bare `MAX(at)` is INV-6-safe, the same shape as the `completedAt` read). `lastActivityAt` still comes back null on the wire for a game with no events yet (the shape does not change, so a client can still tell "active X ago" from "started X ago"); only the ordering coalesces it to `createdAt`. Two games that share a coalesced key break the tie by `createdAt` descending, then `gameId`, so the order is total and deterministic.

Pagination stays anchored to `createdAt`, and this is deliberate: `lastActivityAt` moves as people play, so ordering the whole paginated set by it would let a game jump between pages between two requests and be seen twice or missed. Instead the page is *selected* by the stable `createdAt` DESC cursor exactly as before (the `before` filter is still `created_at < before`, so a row never shifts pages as activity changes), and then the rows of that page, and only that page, are *reordered* by the display key `COALESCE(lastActivityAt, createdAt)` DESC. The honest consequence: an old game with fresh activity rises to the top of its own page but does not jump to page 1. This is the right trade for the signed-in home, which reads only the first page (default limit 50): that bounded set of recents is fully activity-ordered, which is what the home shows, while deep pagination below the fold stays stable and skip-free on `createdAt`.

Because the page is selected by `createdAt` but shown by the coalesced activity key, the visible last row is no longer the page's oldest `createdAt`, so "page by the last row's `createdAt`" no longer holds. `GET /games` therefore returns a server-computed `nextBefore` alongside `games`: the minimum `createdAt` of the page (the correct next cursor under the selection order), or null when the page did not fill to `limit` (the list is exhausted, so there is no next page). A client MUST page by passing this `nextBefore` as the next `before`, never by re-deriving a cursor from the reordered rows. `GET /puzzles` is unaffected: it has no activity dimension, so its rows stay `createdAt` DESC (when the puzzle was last added, so one that is uploaded again comes first) and the last row's `createdAt` remains a valid cursor (a `nextBefore` may be added there later for symmetry; it is not required today).

Both list rows carry the puzzle's `mask`: its black-square silhouette, the pattern only. A `mask` is an array of `rows` strings, each exactly `cols` characters long, where `#` is a black square and `.` is a playable cell. It is derived server-side from the stored puzzle's geometry and block positions (`rows`, `cols`, and the block indices), which the two list endpoints already project without ever selecting the solution-bearing snapshot whole. The mask carries the pattern and nothing else: no letters, no clue numbers, no circles, no solution content of any kind, so INV-6 holds (the silhouette is the same public geometry the OpenGraph preview may show, DESIGN.md section 7, `/og/{gameId}` "geometry only, never fills"). It is the face of the puzzle, the one strong object the signed-in home renders per room and per upload. The reader indexes it row-major like the board (row `r`, column `c` is character `c` of string `r`, cell index `r * cols + c`), so a client can paint it directly. A puzzle stored without materialized geometry is impossible (ingestion always produces `rows`, `cols`, and blocks, DESIGN.md section 7), so `mask` is always present and never null on either list.

The game `name` is optional user content shown back verbatim. It is never normalized or compared, so the ASCII-only casing rule (INV-1) does not apply to it; it is trimmed and capped at 80 characters on write, and absent, null, or empty all read as unnamed. The `inviteCode` on the game view, and on each `GET /games` row (below), is returned only to a member (any role, spectators included, since every member joined via it) and never to a non-member or an unauthenticated caller; it is the same capability code as `POST /games/{id}/join`.

`POST /games/join` joins by the invite code alone, for a caller who holds only the code (a hand-typed or read-aloud code, no `gameId`; web invite links carry both). It resolves the game by its unique invite code and then seats the caller with the exact semantics of `POST /games/{id}/join`: denylist checked first (a kicked user is refused `DENIED`), then an idempotent, non-demoting seat that lands a new full account as `solver` and a guest as `spectator` (owner decision 2026-07-10), guests allowed. The lookup is normalized ASCII-only (INV-1): the invite alphabet is all uppercase ASCII, so a lowercase code resolves iff uppercased, with no locale folding. A code matching no game is `GAME_NOT_FOUND` (the code is the lookup key, so there is no game existence to protect, unlike the id-based join where a wrong code is `DENIED`). The response repeats `/{id}/join`'s `{gameId, role, userId}`; `gameId` is the one value the caller lacked.

**Invite links.** The shareable invite link is short: `https://{invite-host}/{code}`, carrying only the invite code (the join capability), no `gameId` and no name. This is the canonical form every client emits for sharing (copy, QR, system share); the code alphabet is ASCII-only and CHECK-constrained (`^[2-9A-HJ-NP-Z]{8}$`), so a rendered link cannot carry markup or raw caller input. The invite host serves two audiences from `GET /{code}`: a link unfurler receives a static OpenGraph shell (generic copy, never board state or a solution, DESIGN.md section 7), and a browser is redirected (`302`) to the canonical game view `{web-origin}/game/{gameId}?code={code}`, where the signed-out gate and the existing join flow take over. The redirect resolves the code to its `gameId` by the same normalized ASCII-only lookup as `POST /games/join` (INV-1); a code matching no game lands on the web home, not an oracle `404`, and the redirect exposes no `gameId` the long link did not already carry, since the code is the capability. On iOS the invite host is an associated domain, so an installed app opens `{invite-host}/{code}` directly as a universal link, bypassing the web fallback; the app and every scanner accept a code from any recognized form (a bare code, a link with `?code=`, the legacy `/g/{code}`, and this short `{host}/{code}`), each normalized ASCII-only (INV-1). A signed-out web invite on Apple mobile also offers an explicit open-in-app action using the `crossy://` custom scheme, because a universal link cannot fire from a same-page tap in Safari or the in-app browsers invites travel in (Discord); there is no Smart App Banner until a public App Store id exists (#124). Older links keep resolving unchanged: `/game/{id}?code=` renders the game directly, and `/g/{code}` stays the legacy unfurl. The short form is additive and bumps no version (section 14).

**Share links (`design/post-game/SHARE.md`).** A completed game mints a public completion share link, `{share-origin}/s/{token}`, whose OpenGraph image is the solve as a record half out of its sleeve. The `token` is an unguessable 256-bit URL-safe secret (base64url, `^[A-Za-z0-9_-]{43}$`), so it cannot be guessed and carries no `gameId`; it is the sole capability, and it is minted only by a member of a completed game (`POST /games/{id}/share`, the analysis gate). One active (non-revoked) token exists per game, so the mint is idempotent: a re-share returns the same link rather than a second live one, and revoking a link frees the slot for a fresh mint. The `share-origin` is the config-driven public host, the same `{invite-host}` invite links use, so both families of shareable link live on one host; the iPhone app claims the first and leaves `/s/*` to the browser, since it has no screen for a share page. Where the host is unconfigured the origin is the request origin, which also serves `/s`. The share host serves two audiences from `GET /s/{token}`: a link unfurler receives a static OpenGraph shell, and a person sees the same record and sleeve, larger, with everybody and what they were like as text. The pictures are drawn by the server from the SAME letter-free analysis bundle and picks, so they spoil nothing (INV-6): no board letter is read on any share path. An unknown, revoked, or malformed token all resolve to the SAME soft `404` shell, so the surface confirms nothing about token structure and is no valid-vs-invalid oracle; both routes are per-IP rate-limited like the invite unfurl. The card is long-cached (`immutable`), since a completed game's card never changes. Additive and bumps no version (section 14).

**Display name (`GET /me`, `PATCH /me`).** Every account carries a non-null display name once onboarded. `GET /me` is the self-identity read that works before any game exists (an onboarding surface runs before a first join); it returns the raw app-DB `display_name`, which may be null for an account that has not chosen one yet, so a client can detect the nameless state and prompt. The server computes the trigger for the client: `GET /me` carries `needsName`, `!isAnonymous && displayName === null`, so the naming policy lives in one place (the identity service) and the client holds none. `PATCH /me` is the single write path for the name (the JIT mirror only fills a name it is given and never overwrites a chosen one, so an edit cannot ride the mirror). The name is user content shown back verbatim: it is never uppercased or folded (INV-1 casing is cell-values only), and it carries no solution content (INV-6 untouched). The server canonicalizes (Unicode NFC, trim, collapse internal whitespace) and validates (1 to 40 grapheme clusters; rejects control characters, lone zero-width formatters, and bidi overrides; allows every other letter, mark, number, symbol, and emoji, so Unicode names like a cedilla-bearing given name or a Han name are preserved); it enforces no uniqueness. A well-formed body whose name violates a rule returns a named 422 (`NAME_REQUIRED`, `NAME_TOO_LONG`, `NAME_INVALID`); a malformed body (missing field, wrong type) is 400 `VALIDATION`. The write is idempotent on the canonical value and rate-limited per user. Both routes are additive and bump no version (section 14). The wire display name in section 4 stays non-null: where an account has no name the session sends `"Someone"`, as for a tombstoned account whose name was scrubbed (DESIGN.md section 8). A guest's name is `"Guest"`.

**Reaction set (`GET /me`, `PATCH /me`).** Every account carries a personal reaction set, the five emoji its client offers to send (section 9). `GET /me` returns `reactionSet`, either an array of five graphemes in slot order or null; null means the default five (section 9) and is the state of every account until it chooses otherwise, so a client with no stored preference renders the defaults without a write, and a fresh guest reads null like any account. `PATCH /me` is the single write path: `reactionSet` accepts null, which resets to the defaults, or an array of exactly five entries, each exactly one RGI emoji grapheme within the section 9 shape bound (matches `/^\p{RGI_Emoji}$/v`, at most 32 UTF-8 bytes), and all five distinct. There is no curated catalog: any emoji may fill a slot, the same posture the send gate takes (section 9). The set is account-synced, not device-local, so it follows a user across web and iOS, and it works for a guest, whose durable `users` row (the JIT upsert, DESIGN.md section 8) holds the column like any account's. Distinctness compares the exact grapheme strings: two entries that render alike but differ in code points (a variation selector, a skin-tone modifier) are distinct. A malformed body (wrong type, not an array of strings) is 400 `VALIDATION`; a well-formed body whose set violates a rule returns a named 422 in the style of the `NAME_*` codes, `REACTION_SET_LENGTH` (not exactly five), `REACTION_SET_INVALID` (an entry is not one RGI emoji grapheme within the bound), or `REACTION_SET_DUPLICATE` (a repeated entry). The API is the single writer of `users` (INV-7), so the set lives in one column it owns; the session service never reads it, since a `react` carries the grapheme itself (section 9). Both routes are additive and bump no version (section 14).

**Features (`GET /me`, `PATCH /me`).** A feature is a part of Crossy that is on for some accounts and off for the rest. Both routes return `features`, an array of the names on for the caller, each at most once, in no promised order. The names are a closed list this document owns: `studio` (the Studio, for making crosswords), `crews` (section 12d, which also names it for anyone in a crew or asked into one), `slop`, `slopmaking` and `slopunlimited` (section 12e), and `suggest-looks` (section 12c, "Describing a look"). The API decides and the client only reads. The array holds only what is on: a feature that is off, or that the server could not decide in time, is absent, and a guest's array is always empty. A client MUST treat a missing `features` as empty and ignore a name it does not know. `features` tells a client what to show; it never grants access. The API checks again on every route a feature gates, and answers an authenticated caller without the feature exactly as it answers an unknown route, `404` with the same body, so no error code is added. A change to who has a feature may take up to a minute to appear. The field is additive and bumps no version (section 14).

The puzzle `title` and `author` are display metadata parsed from the uploaded document at ingestion. They are shown back verbatim and are never normalized or compared, so INV-1 casing does not apply, and they are not solutions, so INV-6 is untouched; ingestion entity-decodes, trims, and caps each at 200 characters, and absent, null, empty, or non-string all read as null. One exception (owner ruling 2026-07-12, #186): a titleless NYT daily is named at ingest from the document's `publicationDate`, formatted "Weekday, Month D, YYYY" (e.g. "Sunday, July 12, 2026") from hardcoded English names, never locale-aware formatting, so the string is deterministic across servers and locales (the INV-1 spirit applied to display metadata). An explicit title always wins over synthesis. The date is parsed strictly (`YYYY-MM-DD`, round-trip validated, so a rolled-over date like `2026-02-30` is rejected); a malformed or absent date falls back to null and the client's "Untitled" rendering. Naming is display metadata and MUST NOT reject the puzzle. The day a document is dated, its number, its publisher and its editor are kept beside them where the document says so (DESIGN.md D44); they too never reject a puzzle, and no payload carries them but for the publisher, in `puzzleFrom` below. They live on the `puzzles` row (not on `ClientPuzzle`/`ServerPuzzle`, which the solve screen does not need), so they surface only where a client shows them back: `title` and `author` on `GET /puzzles`, `title` in the `puzzle` summary on `GET /games`, and both as the additive top-level `puzzleTitle`/`puzzleAuthor` on the `GET /games/{id}` view (the share card's masthead reads them there; the fields sit beside `puzzle`, which stays exactly `ClientPuzzle`).

**Whether the game is over (`GET /games/{id}`).** The view carries `completedAt` and `abandonedAt`, each an ISO time or null and never both set, read exactly as `GET /games` reads them, so that a client can open a finished game as finished without waiting for the socket. Both null is an ongoing game, one with no `game_state` row included. There is no `status` beside them: the two times settle it. A time that is set is final (INV-4), and the session stores it before it announces the end. Two nulls are only as fresh as the read: the game can end before the socket opens, and `welcome` (section 4) decides wherever the two disagree. Both are additive (section 14): an older server omits them, and a client MUST read absence as "not said", never as ongoing. They say that a game ended, not that it ended while the caller watched, so a client MUST NOT play the finish from them.

**Who is who in a game that is over (`GET /games/{id}`).** Once a game is over, completed or abandoned, each of the view's `members` also carries `displayName` and `color`, for a member who reads it. They are the ones `welcome` gives for that person in `board.participants` (section 4), by the same rules over the same rows: the display name with its fallback, never null, and the wire colour assigned over the whole room with a crew's own colours given first. `members` is in the order of `board.participants`: join time ascending, ties by `userId`. With them and the play log a client can draw the finished board in its colours before the socket answers. A room that is over keeps its colours (section 12g), so they do not change when `welcome` comes, and it decides if they ever differ. Somebody who placed squares and has no seat any more, removed or with their account deleted, is in neither list: a client draws their squares in a neutral of its own and names nobody, from the first answer as from the `welcome`. While the game is being solved both fields are absent, and `welcome` alone says them. Both are additive (section 14): an older server never sends them, and a client that finds either missing on any member waits for the `welcome`.

The member `avatarUrl` is resolved server-side, exactly once, at the same place the display name is (the identity mirror, DESIGN.md section 8): the OAuth identity's avatar from provider metadata when present, else a Gravatar URL derived from the account email, else `null`. The metadata value is user-editable, so the server accepts it only when it is an https avatar URL on a known host, and otherwise treats it as absent. It snapshots onto the same API-owned `users` row under the same single writer (INV-7), so the WebSocket participant payload (section 4) and this REST listing read one resolved value and cannot drift. The email is used only to compute the Gravatar hash server-side and never leaves the server, in this listing or any payload (INV-6 spirit); no client sees or can derive it. `avatarUrl` is opaque and nullable, rendered per section 4's fallback rule.

**Where the puzzle came from, and who may print it (`GET /games/{id}`).** The view carries `puzzleFrom`, `{kind, publisher, addedByYou}`. `kind` is `crossy` for a puzzle made here, in the Studio or by Slop; `publisher` for one taken from a publisher's page, by the browser extension; and `unknown` for anything else, a file above all, which may be a publisher's or its owner's and does not say. `publisher` is a name to print on the page, or null when Crossy holds none: the document's own. `addedByYou` says whether the caller is the person who added the puzzle to Crossy. A client learns nothing from it of who did, when it was not them.

A client offers Print by this rule, which `vectors/printing/from.json` pins and `packages/protocol` holds: a puzzle made here, to everybody in the room; any other, to the person who added it alone. What is printed is the blank page: the grid and the clues the client already holds, never a letter anybody has typed and never an answer, with the publisher's name and the copyright line where there are any. A page of a puzzle that was not made here carries no link to the room. `puzzleFrom` is additive (section 14): an older server omits it, and a client MUST then offer no Print, since it cannot tell. A screen seat (section 12b) is sent null. The rule is about what is offered. Everybody in a room is sent its clues, so nothing here stops a browser's own Print command.

**The row member stack (`GET /games`).** Each row carries `members`, the game's full membership as display identity: per member `{userId, name, avatarUrl, role}`, ordered by join time ascending (the first joiner leads) with ties broken by `userId`, so the order is total and deterministic. This is what lets a client open a room's chrome true at the instant a card is tapped, and paint an identity-true avatar stack on the card, without a second fetch. `name` is the section 4 display name, resolved once at the identity mirror (DESIGN.md section 8) and never null on the wire: where the mirror holds no name the server sends the same "Someone" the session's participant payload sends, so this listing and the live roster read one value and cannot drift. `avatarUrl` is the same opaque nullable field as section 4, rendered per its fallback rule; never an email or anything derived client-side (INV-6 spirit, the paragraph above). `role` is each member's seat, so a client can apply the standing solvers-only display filters; a guest seats `spectator` (the join rules above) and there is no guest flag on the wire. `memberCount` stays on the row as the same total (all roles), and on a current server it equals `members.length`. Each row also carries the game's `inviteCode` under exactly the game view's visibility rule: members only, any role, since every member joined via it. The list is member-scoped by construction (a caller receives only games they belong to), so a row structurally cannot hand the code to a non-member, and the field travels no wider than `GET /games/{id}` already sends it. Both fields are additive (section 14): an older server omits them, and a client reads an absent `members` as empty and an absent `inviteCode` as none.

Unlike every WebSocket message in this document, the puzzle payload carries no literal example here, by design: it is a REST payload owned by ingestion (DESIGN.md section 7), and its full schema (image clues, cross-references, per-cell numbering) is ingestion's to pin. A literal `ClientPuzzle`/`ServerPuzzle` example and its serialization golden land with the ingestion slice (DESIGN.md section 7), not in this document; the load-bearing fact here is only the solution split (INV-6).

**REST error vocabulary.** These codes are the API's own contract (`apps/api/src/http/errors.ts`), listed here so this document reads standalone. Every REST failure returns a small JSON body `{ error, message }` plus the matching HTTP status, so a client keys on a stable string, never on prose. The surface reuses the section 11 names that carry the same meaning across the wire and adds the REST-only codes it needs (sections 12c, 12d, 12e and 12h list the Studio's, the crews', Slop's and the asks' own):

| code | HTTP | meaning |
| --- | --- | --- |
| `UNAUTHORIZED` | 401 | bad or missing bearer token |
| `FULL_ACCOUNT_REQUIRED` | 403 | a guest attempted a create action, or a guest tried to upgrade to solver (DESIGN.md section 8) |
| `NOT_PARTICIPANT` | 403 | authenticated, but not a member of this game |
| `DENIED` | 403 | on the game's denylist, or a wrong invite code |
| `FORBIDDEN` | 403 | a member, but not permitted this action: a non-host kick or abandon, or a host targeting themselves in a kick |
| `GAME_NOT_FOUND` | 404 | unknown `gameId` |
| `PUZZLE_NOT_FOUND` | 404 | unknown `puzzleId` |
| `PICTURE_NOT_FOUND` | 404 | `GET /games/{id}/pictures/{hash}`: one answer for every picture that is not there to be read |
| `ENDING_NOT_FOUND` | 404 | `GET /games/{id}/ending`: one answer for every game that shows no ending, whatever the reason |
| `VALIDATION` | 400 | malformed or missing request body |
| `NAME_REQUIRED` | 422 | `PATCH /me`: the display name is empty after canonicalization (whitespace-only or all-stripped) |
| `NAME_TOO_LONG` | 422 | `PATCH /me`: the display name is over 40 grapheme clusters after canonicalization |
| `NAME_INVALID` | 422 | `PATCH /me`: the display name has a disallowed character (control, lone zero-width, or bidi override) |
| `REACTION_SET_LENGTH` | 422 | `PATCH /me`: `reactionSet` is not exactly five entries |
| `REACTION_SET_INVALID` | 422 | `PATCH /me`: a `reactionSet` entry is not one RGI emoji grapheme within 32 UTF-8 bytes (section 9) |
| `REACTION_SET_DUPLICATE`| 422 | `PATCH /me`: `reactionSet` has a repeated entry (distinctness compares the exact grapheme string) |
| `INTERNAL` | 500 | a server fault, such as a required downstream call failing (the session notify an abandon depends on) |
| `RATE_LIMITED` | 429 | the caller spent a rate-limit window on a code path; carries `Retry-After` |
| `SCREEN_CODE_INVALID` | 422 | `POST /games/{id}/screens`: the code names no pairing waiting for a room; one answer for an unknown, expired or already redeemed code (section 12b) |
| `SCREEN_LIMIT` | 422 | `POST /games/{id}/screens`: the game already has four seats that count toward the cap (section 12b) |
| `SCREEN_PAIRING_NOT_FOUND` | 404 | `POST /screens/{pairingId}/poll`: one answer for an unknown pairing, a wrong `pollSecret`, an unredeemed pairing past its expiry and a spent one (section 12b) |
| `GAME_ENDED` | 409 | `PUT /games/{id}/colour` and `POST /games/{id}/asks`: the puzzle is over; carries `how` (sections 12g and 12h, and section 12d for the crews routes) |
| `COLOUR_TAKEN` | 409 | `PUT /games/{id}/colour`: somebody has this colour; carries `slot` and `free` (section 12g) |

Puzzle ingestion (`POST /puzzles`) rejects an unacceptable puzzle with a named reason, so the user reads why (DESIGN.md section 7). The status split is pinned to what the ACL ships (`apps/api/src/http/errors.ts`, `apps/api/src/puzzles/ingest.ts`): a body that is not a well-formed XWord Info document is `VALIDATION` (400); a document that parses but describes an unacceptable puzzle is one of the named rejections below, each `422`, because the puzzle is well-formed but violates a domain rule the user can read and act on. The named ingestion rejections, from the SP5 corpus study (`reports/spikes/sp5-puzzle-corpus.md`) and the shipped ACL:

| code | HTTP | meaning |
| --- | --- | --- |
| `UNSOLVABLE_CELL` | 422 | a solution cell no legal input can satisfy: ASCII-uppercased it is non-empty, its first character is not in `A-Z0-9`, and the whole string fails `^[A-Z0-9]{1,10}$` (a whole-cell symbol such as `/` or `+`) |
| `REBUS_TOO_LONG` | 422 | a cell whose canonical solution exceeds 10 characters; a named rejection, never a silent truncation |
| `OVERSIZE_GRID` | 422 | a grid past the 25x25 cap, with both dimensions checked independently since real grids are non-square and may be even-dimensioned |
| `AMBIGUOUS_SOLUTION` | 422 | two clues for one slot, or an ipuz square with a different value for each direction |
| `DEGENERATE_GRID` | 422 | zero playable cells, which would make completion vacuous or unreachable (DESIGN.md section 7) |
| `DIAGRAMLESS` | 422 | a diagramless puzzle, a known-incompatible flag v4 does not support (DESIGN.md section 7, D13) |

Barred and uniclue puzzles (section 12 table; DESIGN.md section 7) belong to the same reason-per-rejection contract but ship no code for an XWord Info document: SP5 records no JSON field or flag that identifies either, so there is nothing to trigger on (DESIGN.md section 15). An ipuz file does say that it is barred, and is `BARRED_GRID` (below). Asymmetric grids and unchecked cells are valid puzzles and are never rejected (SP5).

**Multi-format ingestion (the `{format, document}` envelope).** Lands with the extension-ingest wave (ROADMAP Phase 6; DESIGN.md section 7, D21). `POST /puzzles` accepts a second body form, an envelope `{format, document}`: `format` names a registry entry below, and `document` is the raw outlet payload exactly as extracted from a page the user had open, untransformed (the extension is deliberately dumb; DESIGN.md section 7). Dispatch is deterministic and never guesses: a JSON object carrying both a string `format` and a `document` key is the envelope; a body without a `format` key is a bare XWord Info document (the legacy form, equivalent to `format: "xwordinfo"`); a body with `format` but no `document`, or a non-string `format`, is `VALIDATION`.

| format | document |
| --- | --- |
| `xwordinfo` | object: the XWord Info JSON export (the same document the legacy bare body carries) |
| `nyt` | object: the NYT v6 puzzle JSON as present in the nytimes.com puzzle page |
| `guardian` | object: the Guardian crossword JSON embedded in its puzzle page |
| `amuselabs` | string: the encoded AmuseLabs (PuzzleMe) blob as found in the page; decoding is translation and happens server-side, in the ACL |
| `cells-words` | object: a JSON puzzle with a flat row-major `cells` array, a `width`, and a `words` array giving each slot's plain-text clue, direction, and cell indexes; a clue may be empty, and is then stored and sent as an empty `text` |
| `puz` | string: standard base64 of the bytes of an Across Lite `.puz` file, at most 1 MiB once decoded |
| `ipuz` | string: the text of an ipuz file, as it is in the file, at most 1 MiB in UTF-8 |

Every translator lands on the same internal `ServerPuzzle` and the same domain checks, so the named rejections above apply to every format uniformly and the response shape (the `ClientPuzzle` view, INV-6) does not vary by format. Two codes join the REST vocabulary with this envelope:

| code | HTTP | meaning |
| --- | --- | --- |
| `UNKNOWN_FORMAT` | 400 | the envelope names a format not in the registry (typically an extension newer than the server); the message names the format and never echoes the document |
| `SOLUTION_MISSING` | 422 | the document is well-formed but carries no complete solution grid (for example a Guardian payload with `solutionAvailable: false`). A square that lists only the several answers it takes has its answers; v1 requires solutions at ingest so server-side check and completion work unchanged (D11, INV-6) |

Registry names are stable identifiers, never parsed for meaning; outlet format drift is absorbed inside the named translator, so the external format is still parsed exactly once, at the boundary (DESIGN.md section 7, D13). The registry is open-ended: a future format joins by adding a translator, a name, and its fixtures, never by widening an existing translator.

**A square with several right answers.** Every translator reads a square's answers in one way, and each becomes a way for that square to be right (section 10, "Either"). An answer written with a slash, `HOT/COLD`, is two answers, whole on either side: nobody can type a slash. In a `nyt` document the cell's `moreAnswers.valid` lists more of them beside `answer`, or without it. In an ipuz file a list of values in a square is a choice, since the format says of it "multiple values, all apply in all directions"; a value for each direction is not one, and is refused where the two differ. The document's own answer comes first and is the one in `solution`. A listed answer that cannot be typed, or that says another again, is left out. An answer is refused as `UNSOLVABLE_CELL` or `REBUS_TOO_LONG` only when the square has no other.

**Puzzle files (`puz` and `ipuz`).** A person's own file, from anybody and in any state, so nothing it says about its own lengths, places or numbers is trusted. A body over 2 MiB, or a file over 1 MiB, is `FILE_TOO_BIG`. `vectors/puzzle-files/` pins both readers. The named rejections above apply, and these join them:

| code | HTTP | meaning |
| --- | --- | --- |
| `FILE_TOO_BIG` | 413 | the body or the file is over its limit; answered before the puzzle is read, for every format |
| `FILE_DAMAGED` | 400 | the file is of its kind, and is cut short, or its own checksums say it has changed since it was made. Carries `clues`, the number of whole clues there are, when it is cut short among them |
| `PUZZLE_LOCKED` | 422 | the maker locked the answers. Nothing tries to unlock them |
| `NOT_A_CROSSWORD` | 422 | an ipuz file of another kind of puzzle. Carries `kind`: `sudoku`, `wordsearch`, `acrostic`, `arrowword`, or `other` |
| `BARRED_GRID` | 422 | an ipuz file whose answers end at bars between squares |
| `CLUES_MISMATCH` | 422 | the clues are not one for each answer in the grid |

A document that is not of its kind at all is `VALIDATION`. A file that holds no answers, holds only some, or has an X in every square where answers belong is `SOLUTION_MISSING`. Text in a `.puz` file is UTF-8 from version 2 of the format and Windows-1252, which is Latin-1 with the typographic marks, before it. The numbers in the squares are the grid's own (section 13, `numbering`) whatever the file numbers them; a clue finds its answer by the file's numbers.

**What a file has that Crossy does not keep (`leftOut`).** The answer to `POST /puzzles`, `200` and `201`, carries `leftOut` when the file had something a solver would have seen and the puzzle does not have: an array of names, each once, in the order of this table. The client says so to the person who added the file. It is additive, and the list is open: a client MUST say that something was left out for a name it does not know. The names say what kind of thing was left out, and never what it was (INV-6).

| name | what was left out |
| --- | --- |
| `letters` | letters already filled in |
| `shades` | that the squares had several colours; they are all shaded, in one |
| `areas` | outlines round groups of squares |
| `marks` | marks, pictures and lines in or on squares |
| `gaps` | squares that are not in the grid at all; they are black squares |
| `numbers` | the file's own numbering |
| `pictures` | pictures in clues, or the picture on the board |
| `sounds` | sounds in clues |
| `explanations` | the maker's explanation of the answers |
| `difficulty` | how hard the maker says the puzzle is |
| `words` | the end of a note over 5,000 characters or a copyright line over 500 |

**A picture on the board.** `ClientPuzzle` may carry `art`, a list of layers, the first drawn lowest: `{picture, alt, frame}`. `picture` is the SHA-256 of the picture's bytes, 64 lowercase hex digits. `alt` is the maker's words for whoever cannot see it, or null. `frame` is `{x, y, w, h}` in squares from the grid's top left corner, and may pass the grid's edge: `x` and `y` are within 25 of it and no side is longer than 75. `art` is absent when there is none and is in the game's snapshot, so a game keeps what it started with; it is no part of the digest. A layer is named by what draws it: `picture`, or `drawing` ("A strip of boards", below). A client MUST pass over a layer that has no name it knows, so another can be added.

- **What it is for a client.** A picture lies over the bare squares, black ones included, and under everything that says something: numbers, letters, cursors, people's colours, marks and the word being solved. A letter MUST keep a contrast of 4.5 to 1 over it. A client offers to leave pictures out, for that person's own screen, and speaks `alt`. A picture that does not come leaves the plain grid and no broken mark.
- **Reading one.** `GET /games/{id}/pictures/{hash}` gives the bytes to a member, or to the room's own screen (section 12b), and never at a public address. It is `image/png`, `image/gif` or `image/webp`, with `cache-control: private, max-age=31536000, immutable`, since its name is its contents. Anything else is `404 PICTURE_NOT_FOUND`, not to be stored: a hash the game's puzzle does not have, one that is no hash, and one whose bytes are gone.
- **An ending** (INV-6). The server's puzzle may carry `ending: {art}`, what the board turns into once it is solved. Its layers are the same, and one may also say `over: true`: it is drawn over the letters, which no layer of `art` may be. An ending is an answer. Until the game is completed nobody is told of it, not its hash and not that there is one, and its picture is the same `404` as one that never was. In a game that was given up it stays so.
- **Reading an ending.** `GET /games/{id}/ending` gives a member, or the room's own screen (section 12b), `{art}` with the ending's layers once the game is completed, with `cache-control: private, no-cache`. From then on `GET /games/{id}/pictures/{hash}` gives its pictures. Everything else is one and the same `404 ENDING_NOT_FOUND`, not to be stored: a game still being solved, one that was given up, and a puzzle with no ending. Before the solve the server does not look whether there is one, so the answer takes as long either way. The session persists a completion before it tells of it, so a client asks once, when it hears `gameCompleted`, and the finish goes on without one after a `404`. Only a show ("A show", below) can be there later and not then. No other payload tells of an ending, before the solve or after.
- **Showing an ending.** A device that saw the last letter land plays it once over the board, and its own finish follows. One round is played however often the file says to repeat, and it stops on the last frame; a round over 15 seconds is cut there, with a fade to the last frame. The person can skip it from its first moment. A screen seat cannot, since nobody holds it. If the pictures are not ready 1.5 seconds after the last letter, the finish goes on without them. An ending does not stay: once it is over the finished board shows what it shows for any puzzle. A device that opens the room afterwards never plays the ending by itself, and need not fetch its pictures; every device a person holds offers to replay it. Where the person asks for less motion the last frame alone fades in, is held a moment and goes; where they leave pictures out there is no ending. `alt` is spoken once. The replay of the solve shows the board without it. In a room with a screen, a phone counts what follows the finish from when the whole ending is over, skipped or not, so that it never says a title before the screen does. A client that does not know the route asks for nothing and shows its finish as before.
- **Adding one.** The `{format, document}` envelope may carry `pictures` beside the document: up to one for each `place`, `{place, data}`, where `place` is `board` or `ending` and `data` is standard base64. Which pictures a document has, and each frame, is for the translator that knows the format; one it does not name is passed over. Today only `nyt` names any. Its pictures cover the whole drawing of the board, line included, so each passes the grid by that line on every side.
- **What is kept.** A picture is a stranger's. PNG, GIF and WebP are read and never SVG, up to 4 MiB, 2,048 pixels a side and 120 frames. The whole file is checked and a clean copy is written, with the pixels, the palette, the transparency and the timing of frames and nothing else; the hash is the clean copy's. A picture that is not sound, did not come, or could not be kept never refuses a puzzle: the puzzle comes in without it and `leftOut` has `pictures`. That an ending is missing is said to nobody, since that would say there is one.
- A document is at most 2 MiB as before, its pictures not counted. A puzzle added again with pictures, where the row has none, takes them, by the rule for notes below.

**A strip of boards.** A maker can dress a puzzle: how the board looks while people solve it, and what it turns into once they have. That is a strip of two to six boards. The first is the one being solved, the last is the finished one, and a change made on a board holds until a later one changes it. What lies on the boards is a maker's own picture, named by its hash as above, or a `drawing`: paths, each with a colour and a way to move. The server makes a drawing once, when the puzzle is made, and sends the same one to everybody, so a client has one small player for all of them and a new look never needs a new app. `vectors/boards/README.md` holds the format whole, each rule in a sentence, and `vectors/boards/` pins it; the types are `packages/protocol/src/boards.ts`.

- **While the puzzle is being solved.** A drawing on the first board is a layer of `art`, beside the pictures and in the same order: `{drawing, colors, alt, frame}`. `drawing` is `{box, paths, marks}`, laid on `frame` as a picture is. `colors` is `{day, night}`, two lists of `#rrggbb` of one length: night is other colours and nothing else. Either kind of layer may say `on`, `black` or `open`, for the squares it keeps to, and `strength`, 0 to 1. Nothing in `art` moves.
- **What `art` never says** (INV-6). It is made from the first board and from nothing else. Movement, sizes that are still to come, and colours, paths and things that are not seen yet are left out of it, and what is left is counted anew, so two puzzles with the same first board have the same `art`, byte for byte, whatever they end with. A puzzle whose first board is plain has no `art`, as one that nobody dressed. No other payload, error or count may say that a puzzle has a strip, or that something of one was refused.
- **After the solve.** The answer of `GET /games/{id}/ending` may carry `strip` beside `art`: `{things, boards}`, the whole strip, its first board too. `art` is then an empty list. Everything that guards an ending guards it: who may read it and when, and the one `404 ENDING_NOT_FOUND`. The shapes come in the answer itself. Pictures in a strip are read by their hashes as an ending's are.
- **Playing one.** As for any ending ("Showing an ending"), with these in place of what is said there of a picture's rounds and last frame. The strip plays once, from its first board to its last, and when the last board's `hold` is over it goes as any ending does: the finished board then shows what it shows for any puzzle. Where the person asks for less motion the last board is laid over the first in 600 ms, is held a moment and goes, and nothing moves. Where they leave pictures out there is no strip. From the lowest up: the bare squares, the things, the dark, the things that lie over it, lines, numbers and letters, then the things that lie over the letters. The `alt` of each thing on the last board is spoken, in their order, and then the line its letters spell.
- **Letters win.** A letter MUST keep a contrast of 4.5 to 1 over a drawing as over a picture, and each client sees to that as it does for one, since it alone knows the theme, the ink and what is under each letter. While something moves over the open squares it holds enough for whatever crosses them, and not only for the board at either end. A letter that has left or that stands in the dark is no longer there to be read, and one that is lit has the client's own mark under it.
- **What cannot be read.** Nothing in a strip or a drawing is trusted. What cannot be read was never said, and a name nobody knows is passed over, so a newer puzzle is never worse than plainer. A strip over a limit is not read, and the puzzle finishes as one without an ending: six boards, 15,000 ms in all, twenty things, 1,200 shapes and 96 KiB. A `drawing` in `art` is held to the last two by itself.

**A show.** A puzzle can end with a show that is staged on its own board: letters leave their squares and spell something, a black square opens its eyes, the lights go down and a torch goes round. Slop stages one for the puzzles it makes (section 12e). A show is `{props, events, home, still}`: what it brings along, what happens and when, when everything starts back to its place, and the one moment that stands for it. It holds no picture, no words and no drawing of the grid, and it is played on the letters that the room solved. `vectors/stage/README.md` holds the format whole, each rule in a sentence, and `vectors/stage/` pins it; the types are `packages/protocol/src/stage.ts`.

- **Reading it.** The answer of `GET /games/{id}/ending` may carry `show` beside `art`, which is then an empty list. Everything that guards an ending guards it: who may read it and when, and the one `404 ENDING_NOT_FOUND`. A puzzle that has its maker's own ending, a picture or a strip, keeps that one and carries no show.
- **It may not be ready** (INV-6). A show is made while people solve, and can take longer than they do. Before the game is completed nothing says that there is one, that one is being made or that there will be none, and not to whoever asked for the puzzle. If it is not there when the last letter lands the answer is the `404`, and the finish goes on as for any puzzle. Whoever asks later gets it once it is there, so a client that offers to play the ending again asks again when a finished game is opened.
- **Playing one.** As for any ending ("Showing an ending"), with these in place of what is said there of a picture's rounds and last frame. The show plays once, from the finished board back to the finished board, 15 seconds at the most. Every letter is back in its place at the end, always: that is a rule of the stage, and no show can change it. Everybody's colours come after it, with the finish. A show has sounds, and the client has its own for each name; they follow the person's own setting for sound.
- **Less motion.** Where the person asks for less motion the scene at `still` is laid over the board in 600 ms, is held a moment and goes. Nothing moves and nothing is heard.
- **Letters win.** A letter's colour in a show comes from one rule for day and for night, and what cannot be read is drawn in the client's own ink.
- **What cannot be read.** Nothing in a show is trusted, as in a strip. What is over a limit is passed over, and a show over 48 KiB is not read: the puzzle then finishes as one without an ending.
- A client that does not know `drawing` shows a plain board, and one that does not know `strip` finds no layers and shows its finish. Neither has to be told.

**The maker's note and the copyright line.** `ClientPuzzle` carries two optional strings, `note` and `copyright`, each absent when the document has none and never empty. `note` is what the maker wrote to whoever solves the puzzle: the notepad of a `.puz` file, the `intro` and `notes` of an ipuz file with an empty line between them, `notepad` of an XWord Info document, and the note to solvers of a puzzle made in the Studio (section 12c). `copyright` is the line as the document has it. Both are plain text with entities decoded and tags removed; `note` keeps its line breaks as `\n`, with at most one empty line in a row, and `copyright` is one line. `vectors/puzzle-files/note.json` pins this. A note can give an answer away, so a client that shows a note MUST show that there is one and keep the words closed until the person opens them. What a maker wrote to be read after the solve is not a note: it is `explanations` above, and is never sent. Both are in the game's snapshot, so a game keeps what it started with, and neither is part of the digest. Both are additive (section 14): a client that ignores them shows the puzzle it always did.

**Duplicate ingest is idempotent (DESIGN.md D23).** The extension re-posts the same daily puzzle routinely, so `POST /puzzles` is idempotent per account on the puzzle's content: a re-post of a puzzle the caller already uploaded resolves to the existing row rather than creating a copy. The server computes a per-account content digest over the whole puzzle (geometry, circles, solution, and normalized plain clue text; server-side only, never on the wire, INV-6; DESIGN.md section 7). The two outcomes are distinguished only by HTTP status and one additive field:

- **New puzzle:** `201`, body `{ puzzleId, puzzle }` (the `PuzzleView`, `ClientPuzzle`). The `duplicate` field is absent, which reads as `false`.
- **Duplicate:** `200`, body `{ puzzleId, puzzle, duplicate: true }`, where `puzzleId` and `puzzle` are the caller's existing row for this content. The caller always leaves with a usable `puzzleId`.

`duplicate` is an additive optional boolean; a client that ignores it loses nothing (it still has the `puzzleId`), which is why the extension can treat `200` and `201` identically and the web upload surface can key its "you already have this one" affordance on the field. A puzzle added again from a document with a note or a copyright line, where the row has neither, takes both from that document; and one whose document lists other right answers, where the row has none, takes those. Games already started keep what they have. The digest itself never appears in the response or any other payload: it is solution-derived, so surfacing it would leak a solution oracle (INV-6). Dedup is scoped to the caller (`created_by`), so a `200` reveals only that *you* already added this puzzle, never that another account holds it. A `409` is deliberately not used: dedup is not an error, and forcing a conflict status would make both clients special-case a non-failure and re-parse the body for the existing id. This idempotency is orthogonal to the named rejections above: a duplicate is only ever detected after the document has translated and passed every domain check, so an unacceptable puzzle still returns its `422`/`400` rejection, never a `200`.

## 12a. Live Activity push

The iOS app starts a Live Activity locally when it backgrounds an ongoing room. The server keeps that activity current by pushing a new content-state to it over APNs, and ends it when the game reaches a terminal state. This is a server-to-device push channel, separate from the gameplay WebSocket (which carries only the live session) and from the REST core (which owns everything else). The two REST endpoints below register and unregister the per-activity update tokens the push channel needs.

### Content-state payload

One JSON object rides inside the standard APNs Live Activity envelope as `aps.content-state`:

```json
{
  "pucks": [
    {
      "initial": "E",
      "red": 214,
      "green": 178,
      "blue": 92,
      "connected": true,
      "userId": "a1b2c3d4-0001-4a1a-8b2b-000000000001"
    }
  ],
  "filled": 34,
  "total": 78,
  "status": "ongoing",
  "completedAt": null
}
```

- `pucks`: the live roster cluster, at most 4, in presence order. Each puck is render-ready for the island's dark ground: `initial` is a single ASCII-uppercased letter (INV-1), `red`/`green`/`blue` are 8-bit sRGB components (0 to 255) resolved server-side, and `connected` drives away-dimming. The cluster rides the content-state, not the activity's immutable attributes, so a member who joins after the activity started still appears.
- `userId`: optional. The member's opaque user id, the same value the section 4 participant payload carries. The client keys its locally cached avatar art off it. It is null or absent when unknown, and reveals nothing toward the solution (INV-6).
- `filled` / `total`: fill progress as counts. Counts only: no letters, no cell coordinates, nothing derivable toward the solution (INV-6). The lock-screen surface shows how full the grid is, never what fills it.
- `status`: `ongoing`, `completed`, or `abandoned`, mirroring section 4.
- `completedAt`: an ISO 8601 UTC timestamp, set exactly when `status` is `completed`, and null otherwise. An abandoned game never completed, so it carries null.

### APNs envelope and lifecycle

The payload travels inside the standard ActivityKit envelope. An update carries `aps.event: "update"`, a server `aps.timestamp`, and the content-state above under `aps.content-state`.

A terminal state ends the activity, but the two outcomes are not shipped the same way, because done is an event. A completed game announces itself. It ships first as an alerting update: `aps.event: "update"` carrying the final content-state and an `aps.alert` dictionary (`title`, `body`, `sound`), the shape ActivityKit uses to break through, so the system auto-expands the island and lights a dark lock screen. The `title` is a fixed line and the `body` names the room. A short beat later, once the announcement has had its moment, the `end` event follows: `aps.event: "end"` with the same final content-state and a `dismissal-date`, so the last frame is the terminal one and the island then retires. An abandoned game is quiet. It ships as a single `end` event, `aps.event: "end"` with the final content-state and a `dismissal-date`, no alert. The asymmetry is deliberate: an abandonment is not a celebration.

Registration triggers a welcome frame. The moment a member's update token registers, the server sends one authoritative `update` to that member's own tokens, so the freshly backgrounded island shows live server state at once rather than waiting out the debounce window. The welcome carries the current content-state and bypasses the per-game dedupe, since a fresh token has received nothing yet. It also closes a race: a member's own disconnect push can fire before their token lands and be dropped, and the welcome re-delivers current truth once the token exists. Fill updates are leading-edge debounced: a fill after a quiet window pushes immediately at low priority and re-arms the window, while fills inside the window coalesce and flush once as the latest state when the window opens. A content-state identical to the last one sent still never pushes.

The clock is computed on device, never pushed. The activity's immutable attributes carry the room's `firstFillAt` as the anchor, and the widget derives elapsed time from its own clock at each render; under an hour a native system timer ticks the seconds with zero pushes. The clock's register coarsens with the room's age: seconds tick to the hour, an hour to a day reads a static H:MM, a day to a week reads whole days, and past a week the room shows the infinity mark. The schedule is pinned in `vectors/live-activity/clock-schedule.json`, and both the widget's register law and the server's push schedule conform to it. A register change applies only when the widget renders, and the widget cannot schedule its own renders, so the hour boundary carries a server guarantee: when the boundary passes with no update pushed since, the server sends a clock push, an `update` re-asserting the last sent content-state byte for byte. The clock push is deliberately exempt from dedupe, because the render is the message, not the bytes. Any organic update past the boundary satisfies the guarantee instead, and the server fires shortly after the boundary rather than at it, so the device's own clock has crossed the flip before the render lands. A clock push also takes a longer `apns-expiration` than a progress update: it stays honest whenever it is delivered, since the device re-derives the register from its own clock at render, and `aps.timestamp` ordering discards it when a newer frame already applied.

Swift decoding MUST stay tolerant of unknown keys: the payload grows by expand/contract (an additive field bumps nothing, section 14), and the two sides deploy on different clocks. The widget ships inside the app and updates only on an App Store release, while the server deploys independently and continuously, so the server may add a field the installed widget has never seen. The widget MUST ignore any key it does not recognize rather than fail to decode, exactly as section 3 requires of the WebSocket receiver.

### On an Android phone

An Android app shows the same room as an ongoing notification, a Live Update on Android 16, and starts it the same way, when an ongoing room goes to the background. The server decides what to send and when exactly as above, and sends it through Firebase to each Android phone following the room.

The message has `data` and no `notification`: `about` is `room`, then `gameId`, `event`, `at` (when it was sent), `state` (the content-state above, as JSON text) and, on an `end`, `until` (the `dismissal-date`). `event` is `update`, `finish` for the alerting update of a completed game, or `end`. It names nobody and no room: the app has the room's name, its people's names and `firstFillAt` from before it was left, and draws the words itself. `vectors/live-activity/android-sent.json` pins the message for each decision, and `android-read.json` what an app takes from one.

- Firebase does not keep messages in order. An app MUST drop one whose `at` is not later than the last it took for that room, and any for a room it is not following.
- Priority 10 is high priority and 5 is normal. A message lives as long as its `apns-expiration` would, but an `end` lives for twelve hours, since a notification stays until something takes it away.
- `finish` makes its sound once, and what it says stands until the `end`'s `until`. An `end` of any other kind takes the notification away at once and says nothing.
- A notification the person swipes away does not come back until they leave a room again. The app then takes the phone off the room, as it does when it comes to the front.
- The clock follows `clock-schedule.json`: the system's own under an hour, and after that the static reading at each draw, which is what the clock push is for.

### REST endpoints

All are bearer-authenticated with the same tokens as the rest of the API, and live on the core API alongside the section 12 routes.

| Route | Who | Behavior |
| --- | --- | --- |
| `POST /games/{gameId}/live-activity-tokens` | member | `{ token, environment }` registers an ActivityKit per-activity update token; upsert on token conflict; `204` |
| `DELETE /games/{gameId}/live-activity-tokens/{token}` | member | unregister a token; idempotent (`204` even if the row is gone); a caller may delete only rows whose `user_id` is their own |
| `POST /games/{gameId}/live-activity-tokens` | member | `{ token, platform: "android" }`: this Android phone follows this room, and no other; `204` |
| `POST /games/{gameId}/live-activity-tokens/forget` | full account or guest | `{ token }`: this Android phone no longer follows this room; `204`, also when it did not. Only the caller's own, and only for this room |

`POST` requires the caller to be a member of the game (any role), the same membership gate the section 12 member endpoints use: a non-member is `NOT_PARTICIPANT`, an unknown game `GAME_NOT_FOUND`, and a missing token or an `environment` outside `{ sandbox, production }` is `VALIDATION`. The write is an upsert on the token (its primary key), so a re-registration after an app restart refreshes the row rather than erroring. `environment` records which APNs host minted the token: a Debug build mints a sandbox token, so the emitter must push to `api.sandbox.push.apple.com` for it and `api.push.apple.com` for a production token, never the wrong host.

`DELETE` is idempotent and returns `204` whether or not the row existed, so an app tearing down its activity never has to check first. The delete is scoped by `user_id` as well as token, so a caller can remove only their own registrations; another user's token is never touched, and the response does not reveal whether it existed.

**An Android phone's token** is the Firebase installation ID it registers with `POST /devices` (section 12d), by the same shape: Firebase gives an app one, not one for each notification, so the phone follows one room at a time and registering it for another moves it. It is the key to all of that phone's messages, so it is only ever in a body, which is why it is taken off a room by a route of its own and not by an address. This registration is separate from `POST /devices`, which is an account's and is for invitations: a guest follows a room too, and a phone can want one and not the other. `POST /devices/forget` takes the phone off its room as well.

The registry is API-owned (single writer `crossy_api`, INV-7); the push emitter reads it under a SELECT grant, the same cross-service read-coupling shape section 12 already uses for the completion and avatar reads. It carries no board content: a token, the owning `user_id` and `game_id`, the environment, and a `created_at`, nothing solution-bearing (INV-6). Rows are short-lived by nature: a lock-screen Live Activity caps at about 12 hours, so a token older than that is dead. The reader filters by a `created_at` window rather than trusting the table to be swept, so no sweeper job is required for correctness; a stale row simply falls outside the window.

## 12b. Screen seats

A TV paired to a room is a **screen seat**: a connection to one game with its own credential, not a person. It has no user id, no membership, no roster row, no colour, no cursor and no presence. It reads what a member reads and writes one thing, the playback cue (section 9a). Nobody is signed in on the TV, so no person's credential sits on a shared screen, and the TV stays when whoever set it up leaves. `docs/security/screen-seat-threat-model.md` holds the threats and the reasoning behind the numbers below.

**The seat.** The API owns the seat row (single writer, DESIGN.md section 9) and the session reads it. A seat records its `seatId` (a UUID), `gameId`, `pairedBy` (the member who redeemed the code), that member's `joined_at` copied at redemption, `tokenHash`, `createdAt` (the redemption), `expiresAt` (`createdAt` plus 12 hours), `firstUsedAt` and `revokedAt`. `tokenHash` is the lowercase hex SHA-256 of the token's ASCII bytes; the token itself is never stored. `firstUsedAt` is stamped by the API on the first request that carries the seat's credential. Column names are the migration's.

**Pairing always starts from inside the room.** There is no list of rooms to pick from on the TV, and a code alone never yields a token.

1. **The TV asks for a code.** `POST /screens`, unauthenticated, empty body, answers `201 {pairingId, code, pollSecret, expiresAt}`. `pairingId` is a UUID. `code` is six characters drawn uniformly by a CSPRNG from the 28-character alphabet `3479ABCDEFGHJKLMNPQRSTUVWXYZ` (digits and capitals keeping at most one of each look-alike pair: no `0`, `O`, `1`, `I`, `2`, `5`, `6` or `8`), unique among live pairings, single use. `pollSecret` is 256 random bits as 43 characters of base64url, stored hashed. `expiresAt` is 10 minutes on: after it the code redeems nothing. The TV shows the code as two groups of three and a QR of `{invite-host}/tv/{code}`. The `pollSecret` never leaves the TV.
2. **A member redeems it from the room.** Show on a TV opens a code field (and, where there is a camera, an in-app scanner over it). The member types or scans the code there, inside the room. A client MUST NOT redeem a code from a URL it was opened with: a deep link, a universal link or `{invite-host}/tv/{code}` never redeems, never pre-fills the field and never opens Show on a TV, so no link can put a room on a screen. A system camera that scans the QR opens `GET /tv/{code}` on the invite host, a static page that says to open the room and tap Show on a TV: the same page for every code. The app sends `POST /games/{id}/screens {code}` with the member's bearer token. The API reads the code by the rule below, then checks in order: rate limits (`RATE_LIMITED`), the game exists (`GAME_NOT_FOUND`), the caller is a member, any role (`NOT_PARTICIPANT`), the seat cap (`SCREEN_LIMIT`, below), and last the code: it must name a live pairing not yet redeemed (`SCREEN_CODE_INVALID`, one answer for unknown, expired and spent, so the route tells a guesser nothing about which). The code is checked last so that a refusal for any other reason leaves the TV's code redeemable. A game takes a screen whatever its state: ongoing, completed or abandoned, however long ago it ended (owner ruling, 2026-12-15). On success the pairing is bound to the game and spent, the seat row is created without a token, and the API answers `201 {seatId, expiresAt}`.
3. **The TV collects its token.** While it shows the code the TV polls `POST /screens/{pairingId}/poll {pollSecret}` every 2 seconds. Before redemption: `200 {status: "pending", expiresAt}`. Once the code is redeemed, a poll with the right `pollSecret` mints a seat token (256 random bits, 43 characters of base64url), stores its hash on the seat and answers `200 {status: "paired", gameId, seatId, token, expiresAt}`. Until the seat is first used, and no later than 2 minutes after the pairing's `expiresAt`, every such poll mints a fresh token and replaces the hash, so a TV whose response was lost polls again rather than pairing again; the token it replaced stops working. After the seat's first use or that grace, the pairing is spent. An unknown `pairingId`, a wrong `pollSecret` (compared in constant time), an unredeemed pairing past its `expiresAt` and a spent one all answer the same `404 SCREEN_PAIRING_NOT_FOUND`. Every poll response carries `Cache-Control: no-store`. A seat whose token is never collected before the grace ends never gets one: it cannot connect, is not listed and stops counting toward the cap.
4. **The TV connects.** It keeps `{gameId, seatId, token}` in `localStorage`, so a reload reconnects without a new code. Its first request with the new token MUST be `GET /games/{id}` (it needs the puzzle anyway), which stamps `firstUsedAt` and closes collection; only then does it open `wss://{session-host}/games/{gameId}/ws` with `hello {protocolVersion, seat}` (section 2). The session cannot stamp the row, so a TV that connected first would leave collection open until the grace ends. A seat token is never put in a URL.

**The seat cap.** A game holds at most 4 seats that count: those neither revoked nor expired that either have a token or can still be collected (redeemed, uncollected, within 2 minutes of their pairing's `expiresAt`). The API counts them and inserts the new seat under one per-game lock, so two redemptions racing for the last place cannot both win.

**Reading a code.** Every reader of a typed or scanned code, the API on redemption and each client before it sends, applies one rule. An input that starts with `http://` or `https://` (ASCII, either case) is a link: its path must be `/tv/` and exactly one segment, which becomes the input, and any query or fragment is ignored; any other link is no code. Then remove ASCII whitespace (tab, line feed, carriage return, space) and `-`, map `a`-`z` to `A`-`Z` and change nothing else (INV-1), and require `^[3479A-HJ-NP-Z]{6}$`. Reading a link the in-app scanner saw is not redeeming from a URL the app was opened with: the member is already in the room and has chosen Show on a TV. The `code` cases of `vectors/party/seat.json` pin the rule.

**Lifetime.** A seat is expired from its `expiresAt`, 12 hours after pairing, that instant included. Its game's end moves nothing: a seat of a game that completes or is abandoned lives out its 12 hours (owner ruling, 2026-12-15, which removed an earlier bound of 2 hours after the game ended). The handshake cases of `vectors/party/seat.json` pin the bound and its edge, on an ongoing, a completed and an abandoned game.

**Revocation.** A seat belongs to the room, not to whoever paired it. Any member may disconnect it, `DELETE /games/{id}/screens/{seatId}`, which sets `revokedAt` and answers `204` whether or not there was anything to revoke; a `seatId` of another game is left alone and answered the same. The TV may disconnect itself, `DELETE /screens/self` with its seat credential: a malformed token or one that names no seat is `401 UNAUTHORIZED`, and every other request sets `revokedAt` if it is unset and answers `204`, a seat already revoked or expired included. A kick does not revoke a seat, not even one the kicked member paired. After a revocation the API signals the session on the membership-changed channel (DESIGN.md section 6) with the new `change: "screen"`. That signal is a hint and a shortcut, never authority and never the only path: the session re-reads the row of every connected seat at least every 30 seconds whether or not a hint came, and on every hint for the game. Each re-read closes a revoked seat with `error DENIED` (fatal) and close `1008`; an expired seat, or a socket admitted with a token whose hash has since been replaced (step 3), with `error UNAUTHORIZED` (fatal) and close `1008`; and it recomputes the seat's play-log entitlement (below). The session also closes a seat at its expiry by timer, and it checks standing on each frame (below), so a frame from a seat it knows has ended is never acted on. A revocation therefore takes effect within 30 seconds even if the hint never arrives. A TV that meets a fatal error forgets its token and returns to the pairing screen.

**The seat on the wire.** Its handshake and `welcome.self` are section 2's. It receives everything a member connection receives: the board in `welcome` and `sync`, every sequenced event, `playerConnected`, `playerDisconnected`, `cursor`, `reaction`, `flare`, `playback`, `screens`, `screenOptions` and `error`. It never appears in `board.participants` or `board.cursors`, and its sockets never cause `playerConnected` or `playerDisconnected`. It sends `heartbeat` every 15 seconds and is timed out after 45 silent seconds, as a member is (section 9). Its `requestSync` is limited to 1 a second per socket, excess dropped; a member's is not limited, since it is how a member heals a sequence gap and it already sits behind an account the host can kick. The session gates every frame after the handshake by who sent it. A live seat's column splits on the play-log entitlement (below):

| frame | host, solver | spectator | live seat, entitled | live seat, not entitled | revoked seat | expired seat |
| --- | --- | --- | --- | --- | --- | --- |
| `placeLetter`, `clearCell`, `checkPuzzle`, `castCheckVote` | to its handler | `ROLE_FORBIDDEN` | `ROLE_FORBIDDEN` | `ROLE_FORBIDDEN` | fatal `DENIED` | fatal `UNAUTHORIZED` |
| `moveCursor`, `react`, `flare` | to its handler | to its handler | dropped | dropped | fatal `DENIED` | fatal `UNAUTHORIZED` |
| `setScreenOptions` | to the step | to the step | dropped | dropped | fatal `DENIED` | fatal `UNAUTHORIZED` |
| `movePlayback` with `via` `press`, `scrub` or `release` | to the step | to the step | dropped | dropped | fatal `DENIED` | fatal `UNAUTHORIZED` |
| `movePlayback` with `via` exactly `cue` | to the step | to the step | to the step | dropped | fatal `DENIED` | fatal `UNAUTHORIZED` |
| `heartbeat`, `requestSync` | handled | handled | handled | handled | fatal `DENIED` | fatal `UNAUTHORIZED` |
| a second `hello` | dropped | dropped | dropped | dropped | fatal `DENIED` | fatal `UNAUTHORIZED` |
| an unknown type | `UNKNOWN_TYPE` | `UNKNOWN_TYPE` | dropped | dropped | fatal `DENIED` | fatal `UNAUTHORIZED` |

"To its handler" and "to the step" mean the gate lets the frame through and the frame's own rules decide it: the engine for a mutation, `stepPlayback` for a `movePlayback` (section 9a), which still drops a member who may not drive or a stale cue, `stepScreenOptions` for a `setScreenOptions` (section 9b), and the flare rules for a `flare` (section 9), which drop a spectator's. `ROLE_FORBIDDEN` is non-fatal and echoes the frame's `commandId`. "Dropped" sends nothing. A fatal error is followed by close `1008`. A `movePlayback` from a seat whose `via` is missing or anything but exactly `cue` (`Cue` included, INV-1) is dropped. The table covers well-formed frames; a malformed one is section 11's drop-and-log for every connection. The gate cases of `vectors/party/seat.json` pin every cell.

**The play-log entitlement.** A seat holds it iff its game has completed, the pairer's `joined_at` copied onto the seat at redemption is at or before `completed_at`, and the pairer was still a member at completion and has not left since by deleting their account: they hold a membership now, or they are on the game's denylist with a `kicked_at` after `completed_at`. A pairer kicked before completion, or at its instant, was not a member at completion. A pairer kicked after it keeps the seat entitled, by owner ruling. A deleted account has neither a membership nor a denylist row (DESIGN.md section 8), so it is not entitled either. A game that has not completed, an abandoned one included, entitles no seat. Losing or never having the entitlement never stops a seat working: it still reads the room as the room's TV. The session works the entitlement out at the seat's handshake, again when the game completes, and on every re-read (above); the handshake cases pin it. It decides three things: whether the seat may read the play log (below), whether its cue passes the gate, and whether `board.screens` counts it. A seat without it has no rows to point at, so its cue is dropped at the gate and the count leaves it out. Every device's pacing goes by that count (the step's `seatConnected` is `screens > 0`, and a follower paces or holds by it), so a TV without the play log never silences the member in `by` and no phone ever waits for its pace.

**`board.screens`.** The announced number of seats with the play-log entitlement holding at least one open socket to the room. A seat with two sockets, a reload that overlaps its old socket, counts once; a seat without the entitlement is not counted, since it can neither follow the replay nor pace it. A rise is announced at once. A fall is announced only once a settle of a few seconds has passed with the count still lower, so a TV that drops and comes straight back is never seen to leave; the settle's length is the session's. Every snapshot carries the announced count (section 4), a `screens {count}` notice goes to every connection each time it changes, and `stepPlayback`'s `seatConnected` is `screens > 0` on that same count, so pacing does not flicker either. A phone reads it to default Watching together on and to know a TV paces the room. Every live seat, counted or not, is listed in the room menu (`GET /games/{id}/screens`, below). A seat holds at most 3 sockets, entitled or not; opening a fourth closes its oldest with close `4001`, opened elsewhere, which a TV does not reconnect from and reads as "this room is now showing on another screen". The screens cases of `vectors/party/seat.json` pin the count, the settle, the cap and its close code.

**What a seat reads over REST.** The seat credential travels as `Authorization: Seat <token>`, never as `Bearer`, so no seat token ever reaches the identity provider's verifier. The API accepts it on exactly these routes, and only for the seat's own game:

- `GET /games/{id}`: the game view, so the TV has the `ClientPuzzle`, the members and the titles. `inviteCode` is present only while the game is in the lobby, and `null` otherwise (owner ruling, 2026-12-15), since the lobby is the only time the TV draws the join QR unasked. Outside the lobby a seat learns the code only from `board.screenOptions` and the `screenOptions` notice, and only while a member has the join code on (section 9b). The game is in the lobby while it is ongoing and its `game_state.first_fill_at` is null (no `game_state` row reads as null): no letter has been placed. The session sets `first_fill_at` once, with the first `placeLetter`, and never clears it, so clearing the board does not return a room to the lobby. Once the first letter is placed, or the game ends, played or not, the view is still served `200` with `inviteCode: null`; that is the whole refusal, never an error, since the TV needs the view for the rest of the game. The API reads the column the session last flushed, so the code can outlast the first letter by the session's write-behind window (DESIGN.md D14, about five seconds). `completedAt` and `abandonedAt` are served to a seat as to a member, in every status: they are what its `welcome` already tells it (section 4), a moment sooner. `members` has neither `displayName` nor `color` for a seat, whatever the game's state: a TV learns both from its `welcome`.
- `GET /games/{id}/pictures/{hash}`, as a member reads it (section 12, "A picture on the board").
- `GET /games/{id}/ending`, as a member reads it, play log or none. A game that has not completed is `404 ENDING_NOT_FOUND`, the answer for a puzzle without one, and not the `GAME_NOT_FOUND` of the two routes below.
- `GET /games/{id}/picks`, for a completed game only, as a member reads it. A seat's read may be the game's first, which chooses and stores the picks (section 12); that is the same write any member's first read makes.
- `GET /games/{id}/keystrokes`, for a completed game only, and iff the seat holds the play-log entitlement. So pairing a TV is never a way for a later joiner to see the play, and the TV takes the room's entitlement, not the viewer's.
- `DELETE /screens/self` (Revocation, above).

Every other route refuses a seat credential `401 UNAUTHORIZED`. On the game routes the checks run in this order: a malformed or unknown token `401 UNAUTHORIZED`, an unknown game `404 GAME_NOT_FOUND`, another game's seat `403 NOT_PARTICIPANT`, a revoked seat `403 DENIED`, an expired seat `401 UNAUTHORIZED`; then, for the picks and the play log and not for the ending, a game that has not completed, an ongoing or an abandoned one, `404 GAME_NOT_FOUND`, exactly as the member routes answer; then, for the play log alone, a seat without the entitlement `403 NOT_PARTICIPANT`. The completion check comes before the entitlement, so an uncompleted game's play log is never one entitlement bug away. A seat reaches no solution (INV-6): each route it may call serves what it serves a member, the `ClientPuzzle`, letter-free picks, or letters members typed. It never reaches the analysis bundle, a share link, a join or a membership: a seat token is not a user credential and the API never maps one to a user. The reads cases of `vectors/party/seat.json` pin every answer.

`GET /games/{id}/screens` gives members the room menu's list: the live seats, oldest first, `{screens: [{seatId, pairedBy, createdAt, expiresAt}]}`. A seat is live when its token was collected and it is neither revoked nor expired. The menu names a seat "TV" with who paired it; there is no free-text label.

**Passivation.** A seat socket keeps the game's actor alive, but only for 2 hours after the room's last member connection left. The grace is measured from that moment and from nothing else: a seat connecting or reconnecting never resets it, and only a member connecting ends it. The session keeps the moment per game in memory that outlives the actor, so a passivated room still knows it; if the session has none for a game (no member has connected since the process started), the grace counts from the first seat it admitted there. When the grace runs out the session closes the seat sockets with `1013` (try again later) and passivates as usual, which drops `playback` (section 9a). From then until a member connects, a seat's `hello` that passes every check of section 2 is answered with close `1013` and no error frame, without hydrating the actor. A TV closed with `1013` keeps its token, keeps showing the last board, and tries its `hello` again every 60 seconds; once a member is back, the next try is admitted. So a TV alone in a room holds its actor for at most 2 hours, however often it reconnects.

**Rate limits.** A client IP is the address the edge reports for the request; it is meaningful only for traffic that came through the edge. An IPv6 address is keyed by its /64, so one host cannot spread its attempts across its own subnet. The API's limits are per instance of its limiter (`apps/api/src/http/rate-limit.ts`), behind the edge's own rules; every request counts, refused or not, and excess is `429 RATE_LIMITED` with `Retry-After`. The session's are per instance too; a seat over one of its handshake limits is closed `1013` with no error frame, so a TV behind a busy address keeps its token and tries again later.

| where | what | keyed by | limit |
| --- | --- | --- | --- |
| API | `POST /screens` | client IP | 10 per 10 minutes |
| API | `POST /screens/{pairingId}/poll` | pairing | 60 per minute |
| API | `POST /screens/{pairingId}/poll` | client IP | 300 per minute |
| API | `POST /games/{id}/screens` | user | 10 per 10 minutes |
| API | `POST /games/{id}/screens` | client IP | 30 per 10 minutes |
| API | the seat-credential routes above | seat | 120 per minute |
| API | a seat credential refused `UNAUTHORIZED` | client IP | 20 per 10 minutes |
| session | seat handshakes | seat | 10 per minute |
| session | seat handshakes refused `UNAUTHORIZED` | client IP | 20 per 10 minutes |
| session | a seat socket's `requestSync` | socket | 1 per second |

Once a client IP has spent its failed-authentication budget, the API answers every seat-credential request from it `429` and the session closes every seat handshake from it `1013`, valid or not, until the window passes.

`vectors/party/seat.json` pins the gate, the seat's handshake order, expiry and play-log entitlement, its REST reads, `board.screens` with its settle and socket cap, and the code rule. The REST writes, the rate limits and the session's timers, the idle grace and the re-read included, are the API's and the session's to test.

## 12c. The Studio

The Studio is where people make crosswords. A puzzle being made is one JSON document, saved whole; `design/studio/ARCHITECTURE.md` owns its shape and its rules, and `packages/protocol/src/studio` holds its types and the types of every body below. This section owns the routes that keep it in the maker's account and publish it.

**A maker's letters go to that maker and nobody else, on these routes and no others (INV-S10).** Every route takes a bearer token and a full account; a guest gets `FULL_ACCOUNT_REQUIRED`. A puzzle that belongs to someone else is answered exactly as one that does not exist, with one exception: creating a puzzle under an id that is taken. A screen seat reads none of it (section 12b). Answers are sent with `Cache-Control: no-store`.

| Route | Behavior |
| --- | --- |
| `PUT /studio/puzzles/{id}` with `If-None-Match: *` | create, behind the `studio` feature (section 12); `{document}`; `201 {revision, updatedAt}` |
| `PUT /studio/puzzles/{id}` with `If-Match: "r{revision}"` | save; `{document, keepPrevious?: "clash"}`; `200 {revision, updatedAt}` |
| `GET /studio/puzzles` | `{puzzles, next}`: the caller's puzzles, most recently saved first, each `{id, title, rows, cols, preset, progress, picture, revision, editions, published, createdAt, updatedAt}`; `?trash=1` lists the trash, most recently deleted first, each with `deletedAt`; `limit` (default 50, max 100) and `cursor` |
| `GET /studio/puzzles/{id}` | `200 {id, revision, document, createdAt, updatedAt}` with `ETag: "r{revision}"`; `304` when `If-None-Match` names the current revision |
| `DELETE /studio/puzzles/{id}` | to the trash; `204`, and `204` again if it is there already |
| `POST /studio/puzzles/{id}/undelete` | out of the trash; `200 {revision, updatedAt}`, the same if it was not in it |
| `GET /studio/puzzles/{id}/versions` | `{versions, next}`, newest first, each `{id, kind, name, revision, createdAt, progress}`; `limit` and `cursor` as above |
| `POST /studio/puzzles/{id}/versions` | `{name, revision}` keeps what is saved now under a name; `201` with the version; `412` if the puzzle has moved past `revision` |
| `GET /studio/puzzles/{id}/versions/{versionId}` | the version with its `document` |
| `PATCH /studio/puzzles/{id}/versions/{versionId}` | `{name}`; `200` with the version; a version that is given a name becomes a `named` one |
| `DELETE /studio/puzzles/{id}/versions/{versionId}` | `204` |
| `POST /studio/puzzles/{id}/restore` with `If-Match` | `{versionId}`; writes a new revision equal to that version and keeps what it replaced as a `restore` version; `200 {revision, updatedAt}` |
| `POST /studio/puzzles/{id}/editions` with `Idempotency-Key: {uuid}` | publish; `{revision}`; `201 {edition}`, or `200 {edition, unchanged: true}`; a puzzle's first edition is behind the `studio` feature |
| `GET /studio/puzzles/{id}/editions` | `{editions}`, latest first, each `{number, puzzleId, change, revision, publishedAt, withdrawnAt}` |
| `POST /studio/puzzles/{id}/editions/{number}/withdraw` | `200 {edition}`; the same again if it is withdrawn already |
| `POST /studio/looks` | describe a look, behind the features `studio` and `suggest-looks`; "Describing a look" below |

**Ids and revisions.** The device mints a puzzle's id, a UUID, so a puzzle can start offline. `revision` starts at 1 and goes up by one with each accepted save or restore. A client builds `If-Match` from the `revision` it was given and never from a received `ETag`, which a proxy may have weakened. `If-Match` names exactly one strong tag.

**Creating.** Creating is idempotent by id, since an answer can be lost:

- the same maker sending the same document gets `200` with the current revision;
- the same maker with a different document gets `412 REVISION_MISMATCH`, as a save that started from nothing would;
- anyone else gets `409 PUZZLE_EXISTS`, which says nothing more.

A caller without the feature gets section 12's `404`, which has no error code. The puzzle stays on the device. Publishing a puzzle's first edition asks for the feature too, and so does describing a look. No other route does: owning a puzzle is what lets a maker read it and save it.

**Saving.** Every save names the revision it started from (INV-S6). Without `If-Match` it is `428 PRECONDITION_REQUIRED`. When another save landed first it is `412 REVISION_MISMATCH` with the current `revision`, and nothing is written. The device then opens the current document, settles the two, and saves again from the new revision. When it cannot settle them it sends its own document with `keepPrevious: "clash"`, and the copy being replaced is kept as a version in the same transaction, so neither is lost.

A save whose document equals the stored one is answered `200` with the current revision, whatever revision it names, and writes nothing. That makes a repeated save safe. Equal means the same JSON values, whatever the order of their keys. Create and restore follow the same rule.

**Documents.** The server runs the document's own checks on every create and save and refuses one that breaks a rule with `422 DOCUMENT_INVALID` and `problems`, each `{rule, at}`: a rule's name and an address in the document. An address can hold an answer's letters, so a client never logs one. A field the checks do not know is kept and sent back. A document older than the stored one's schema is `409 SCHEMA_TOO_OLD`; one newer than the server knows is `422 SCHEMA_UNKNOWN`. The newest schema is 2, in which a black square can be a suggestion as a letter can; publishing reads such a black square as any other. A document is sent back as it was saved, so a reader brings an older one up to date.

**The list.** `progress` is `{squares, filled, entries, clued}`, counts alone. `picture` is the grid as rows of characters: `#` a block, `_` a void, `o` a square with a letter, `.` a square without. It never holds a letter. `cursor` is opaque: pass the last page's `next`, which is null on the last page.

**The trash.** A deleted puzzle can be restored for 30 days, and is then removed with its versions. While it is there, every route on it answers `409 PUZZLE_DELETED`, but for `DELETE`, `undelete`, and the list and withdrawal of its editions. A save is refused this way so that work done on another device is not lost without a word: that device keeps its copy and can restore the puzzle.

**Versions.** `kind` is why a version was kept: `automatic` as the maker worked, `named`, `clash`, `restore`, or `edition`, the puzzle as it was published. The server makes an automatic one when a save arrives more than ten minutes after the last automatic, clash or restore version, of the puzzle as it was before that save. Automatic and restore versions are thinned as they age, to 50 at most for a puzzle. Named ones stay until the maker deletes them. So do clash ones, up to 200 for a puzzle: past that the oldest goes, so a save that settles a clash is never refused for want of room. An edition's stays as it is: naming or deleting one is `409 VERSION_PUBLISHED`. A name is 1 to 200 characters after trimming. Naming the same content the same way twice answers the version that exists, `200`.

**Publishing.** An edition is a copy of the puzzle that people solve. Publishing checks what is saved at `revision` (`412` if the puzzle has moved), turns it into the same stored puzzle an upload becomes, puts that in the maker's library, and answers with its `puzzleId`, which `POST /games` takes like any other. Everything a solver is sent comes from that puzzle under section 12's rules, so no solution reaches one (INV-6), and only what a solver needs is published: no note, suggestion or unaccepted clue (INV-S12). A puzzle that is not ready is `422 NOT_PUBLISHABLE` with `errors`, each `{code, squares?, entries?}`, and nothing is written.

- **A correction is a new edition**, numbered one higher, and the library then shows that one in place of the last. A room keeps the puzzle it started with. `change` says what differs from the edition before: `clues`, or `grid` for anything in the grid, its letters included; `first` for the first; `none` when a withdrawn puzzle is published again as it was.
- **The same puzzle again** adds no edition: `200` with the latest one and `unchanged: true`. The same puzzle is the same grid, letters and clue text (section 12, "Duplicate ingest"). A new title, byline, copyright line or note to solvers, new styling in a clue or a new look is not a new edition: publishing puts it on the puzzle in the library, and rooms already playing show the new title and byline when they next load. They keep the look they started with.
- **A look** the maker gave the puzzle is published with it, as `art` and `ending` (section 12, "A strip of boards"). One that goes past a limit there, or ends with a line that is not in the grid, is an error: `LOOK_TOO_LONG`, `LOOK_TOO_MUCH` or `LOOK_LINE_NOT_IN_GRID`.
- **Somebody else's name.** A byline or a copyright line that came in with a file the puzzle was opened from is an error, `NAME_FROM_FILE`, until the maker writes another or says that the puzzle is theirs, alone or with others. The document says where a name came from (`design/studio/ARCHITECTURE.md`, section 6.4); a name written in the Studio is never in the way. Opening, editing and exporting such a puzzle are free.
- **Going back** to an earlier puzzle is a new edition with that puzzle's own `puzzleId`.
- **A lost answer.** `Idempotency-Key` is a UUID the device makes for each press of Publish; without one the request is `400 VALIDATION`. The same key again answers `201` with the edition it made, as that edition is now, whatever was published since. The same key for another puzzle or `revision` is `422 IDEMPOTENCY_KEY_REUSED`. An answer of `unchanged` or an error wrote no edition, so its key is not remembered.
- **Withdrawing** an edition takes its puzzle out of the library, and no new room can start on it. Rooms already playing go on. Withdrawing the latest does not bring the one before it back; publishing again does make a new edition. A withdrawal cannot be undone.
- **The maker's own upload** of the same puzzle is the same puzzle in the library. Replacing or withdrawing an edition leaves it there, and uploading a puzzle that was withdrawn brings it back. So does another Studio puzzle whose latest edition is the same.
- **The trash.** A deleted puzzle's editions stay published. They can be listed and withdrawn while it is in the trash and after it is gone.

**Describing a look.** `POST /studio/looks` takes a maker's words for how a puzzle should look and streams back a look as the marks are drawn. The request names no puzzle and the server changes none: the client decides whether to put the look in its document. A caller without both features gets section 12's `404`. `design/studio/DESCRIBE.md` has the reasons.

```json
{
  "words": "an iron fence, and ivy grows through the bars after the solve",
  "title": "Good Neighbors",
  "grid": { "rows": 15, "cols": 15, "black": 38 },
  "now": null,
  "at": null
}
```

- `words` is one line of 1 to 300 characters after trimming. `title` is at most 200, and may be empty.
- `grid` is two sizes and a count. A client MUST NOT send a letter of the grid, an answer or a clue.
- `now` is the described look on the board, or null for none. With a look, the words change that look. With null, the words make a new one.
- `at` is the thing the maker points at: `{"part": "p3"}`, a part of `now` by its id; `{"squares": ["0/2"]}`, each `row/col` from 0; or null.
- `only: "ending"`, optional, asks for the ending alone.

A body is at most 64 KB (65,536 bytes), refused with `413 DOCUMENT_TOO_LARGE` before it is parsed. `now` comes from a client and goes to a model, so the API and the maker each MUST read `now` with the reader in `packages/studio` first. A look that does not pass is `400 VALIDATION`, and no model is asked.

The answer is `200` with `Content-Type: application/x-ndjson`: one JSON object on a line, each with a `type`, sent as soon as there is a mark to draw.

| `type` | Carries | Meaning |
| --- | --- | --- |
| `look` | `look`, `whole` | the described look so far, complete in itself, in place of the last one. `whole: true` means the client can keep this look. A look comes whole first, and then again with its ending |
| `done` | `cannot` | the end. `cannot` lists the things a look cannot do, each as one word that the maker typed, and is usually empty. The client writes the sentence |
| `failed` | `why` | the end: `refused`, `slow` or `unfinished`. A look that came whole earlier still stands |

An answer with neither `done` nor `failed` was cut off, and reads as `unfinished`. A client ignores an unknown `type`, reads an unknown `why` as `unfinished`, and reads every `look` with the same reader, dropping any part that fails. A client SHOULD draw a look that is not whole, and MUST NOT save one.

**What was not pointed at stays unchanged, and the maker and the client both enforce this rule.** The maker lays the model's change on `now`, so that every other part of `look` equals the same part of `now`. The client does not rely on the maker: with `at` set, a client MUST take only the part or the squares it pointed at from the answer, and keep its own document for the rest. Without `at`, a client changes only the things that came with the described look.

Closing the request stops the work. A person has one ask at a time; a second is `409 LOOK_RUNNING`. Each person has a number of asks in any 24 hours, counted back from now. Past that number an ask is `429 LOOK_DAY_FULL` with `nextAt` and `Retry-After`. An ask counts once a model was asked, whatever the answer was. When describing is closed for everybody the answer is `503 LOOK_CLOSED`, which covers every cause and names none.

**Limits.** A request body is at most 1 MB (1,048,576 bytes), refused with `413 DOCUMENT_TOO_LARGE` before it is parsed. An account holds at most 500 puzzles outside the trash (create and undelete), and a puzzle at most 200 named versions (naming one); past either is `422 LIMIT_REACHED` with `limit` (`puzzles` or `versions`) and `max`, and nothing is written. A save is never refused for a count. Each account may make 60 writes and 600 reads a minute, and publish 20 times an hour, then gets `429 RATE_LIMITED` with `Retry-After`.

**Errors.** Section 12's body, `{error, message}`, with these codes added. The API logs codes and counts, never a document, an address in one, or a title (INV-S11).

| Code | HTTP | Meaning |
| --- | --- | --- |
| `STUDIO_PUZZLE_NOT_FOUND` | 404 | no such puzzle of the caller's |
| `VERSION_NOT_FOUND` | 404 | no such version of this puzzle |
| `EDITION_NOT_FOUND` | 404 | no such edition of a puzzle of the caller's |
| `PUZZLE_EXISTS` | 409 | create: the id is taken |
| `PUZZLE_DELETED` | 409 | the puzzle is in the trash |
| `VERSION_PUBLISHED` | 409 | the version is an edition's, and stays as it is |
| `SCHEMA_TOO_OLD` | 409 | the stored document has a newer schema than the one sent; reload |
| `LOOK_RUNNING` | 409 | the caller is already having a look described |
| `REVISION_MISMATCH` | 412 | the puzzle is not at the revision named; carries the current `revision` |
| `DOCUMENT_TOO_LARGE` | 413 | the body is over 1 MB, or over 64 KB on `POST /studio/looks` |
| `DOCUMENT_INVALID` | 422 | the document breaks a rule; carries `problems`, at most 50 |
| `SCHEMA_UNKNOWN` | 422 | the document's schema is newer than the server knows |
| `NOT_PUBLISHABLE` | 422 | the puzzle is not ready; carries `errors` |
| `IDEMPOTENCY_KEY_REUSED` | 422 | the key published something else |
| `LIMIT_REACHED` | 422 | a limit above; carries `limit` and `max` |
| `PRECONDITION_REQUIRED` | 428 | a save or a restore without `If-Match` |
| `LOOK_DAY_FULL` | 429 | the caller has reached the number of asks in 24 hours; carries `nextAt`, and `Retry-After` |
| `LOOK_CLOSED` | 503 | describing is closed for everybody |

## 12d. Crews

A **crew** is up to twelve people who solve together. Anyone in one starts a puzzle for all of them: an ordinary room, marked as the crew's, and an invitation for each of the others. `packages/protocol/src/crews` holds the type of every body below and the rules the vectors pin (`vectors/crews/`); `design/crews/ARCHITECTURE.md` holds the tables and the reasons.

Every route takes a bearer token and a full account (`FULL_ACCOUNT_REQUIRED`), but the one public read. A screen seat reads none of it (section 12b). A crew that does not exist and one the caller is not in are answered alike, `404 CREW_NOT_FOUND`, and so are an invitation that does not exist and someone else's, `404 INVITATION_NOT_FOUND`. Answers are sent with `Cache-Control: no-store`, but `GET /invitations` (below).

**What a person asked and never in the room may see (INV-6).** A finished board is the solution, and a person who was invited to a puzzle and missed it may still want to solve it. So an invitation lets a person in only while the puzzle is being solved, and never carries the room's invite code.

| | asked, puzzle on | joined while it was on | asked, never in it, puzzle solved |
| --- | --- | --- | --- |
| title, size, pattern of black squares | yes | yes | yes |
| who started it, which of the crew are in the room now | yes | yes | who started it |
| about how full the board is, in six steps | yes | yes | no |
| which of the crew solved it, how many others, how long it took | nothing to say yet | yes | yes |
| clues | no | yes | **no** |
| any letter, on the live board or the finished one | no | yes | **no** |
| who placed which square, in what order, as colours | no | once it is solved | yes, to someone in the crew |
| the analysis, the play log, the picks | no | yes | **no** |
| the room's invite code | no | yes | **no** |

No crews route makes a membership in a game that is solved or closed, and every route and socket that serves a letter or a clue asks for a membership. No type on these routes has a field for a letter, a clue or an invite code. The one clue a person outside a room is shown is one somebody in it asked them about, by the routes of section 12h. Someone may still send the person the room's own link, and section 12's rules apply to that as before.

### Routes

| Route | Who | Behavior |
| --- | --- | --- |
| `GET /crews` | full account | `{crews: [Crew]}`, the caller's, most recently played first |
| `POST /crews` | full account with the `crews` feature (section 12) | `{name?, fromGameId?, people?}`; `201 {crew, puzzleIn}`, or `200` with the same when these people are already one of the caller's crews; "Making a crew" below |
| `GET /crews/{id}` | in it | `{crew, link, games, nextBefore}`: the crew's page, its link, and its ten latest solved puzzles |
| `GET /crews/{id}/games?before=` | in it | `{games, nextBefore}`, ten more; `before` is the last page's `nextBefore`, null on the last |
| `GET /crews/{id}/tiles?before=` | in it | `{tiles, places, stones, nextBefore}`: every solved puzzle as colours, where each one lies, fifty at a time and the last solved first; `before` is the last page's `nextBefore`, null on the last; "Puzzles laid out" below |
| `PATCH /crews/{id}` | in it | `{name}`; null takes the name off; `200 {crew}` |
| `PATCH /crews/{id}/me` | in it; `seen: "removed"` also from someone removed | `{invitations: "on" \| "muted"}`, or `{seen: "quiet" \| "removed"}` once home has said so; `204`. Muting a crew quiets asks as well (section 12h, "Mute") |
| `DELETE /crews/{id}/me` | full account | leave; `204`, and `204` again when already out |
| `POST /crews/{id}/people` | in it | `{fromGameId, people}`: ask people from a finished room into the crew, and with nobody named add its puzzle alone; `200 {crew, puzzleIn}`; "Adding people" and "Adding a puzzle" below |
| `DELETE /crews/{id}/people/{userId}` | whoever has been in longest; for someone only asked, also whoever asked them | remove a person, or take a question back; `204`, also when they are not there; `FORBIDDEN` for anyone else, and for oneself |
| `POST /crews/{id}/link` | in it | a new link; the old one stops at once; `200 {link}` |
| `GET /crews/link/{token}` | public | `{name, people: [{name, firstName, slot}], full}`, or `410 CREW_LINK_REPLACED`, or `404 CREW_LINK_NOT_FOUND` |
| `POST /crews/join` | full account | `{token}`; `200 {crewId}`, the same when already in |
| `POST /crews/{id}/games/{gameId}/join` | in it | come into the crew's puzzle without an invitation; `200 {gameId, role}`; `409 GAME_ENDED` when it is over, `404 GAME_NOT_FOUND` when it is not this crew's |
| `POST /crews/{id}/games/{gameId}/invite` | in it, with a seat in the room | invite the crew to a puzzle that is being solved; no body; `200 {crew, puzzleIn}`; "Inviting a crew midway" below |
| `DELETE /crews/{id}/games/{gameId}` | in it, and whoever may ("Taking a puzzle out" below) | take a puzzle out of the crew; `204`, also when it is not one of the crew's; `FORBIDDEN` for anyone else in the crew |
| `POST /crews/{id}/slop/{waitingRoomId}/join` | in it | come into the crew's puzzle being made without an invitation; "A puzzle being made" below |
| `GET /invitations` | full account | `{waiting, passed, ended, notices}`, the caller's own; "The list" below |
| `POST /invitations/{id}/join` | the person asked | `200 {gameId, role}` for a puzzle, `200 {waitingRoomId}` for a puzzle still being made, `200 {crewId}` for a crew |
| `PATCH /invitations/{id}` | the person asked | `{mark: "passed" \| "waiting" \| "aside" \| "told"}`; `204` |

```json
{
  "crewId": "...",
  "name": null,
  "madeBy": "<userId>",
  "canRemove": "<userId>",
  "people": [
    { "userId": "...", "name": "Maya", "avatarUrl": null, "slot": 0, "joinedAt": "2026-12-22T19:42:00.000Z", "asked": false },
    { "userId": "...", "name": "Theo", "avatarUrl": null, "slot": 3, "joinedAt": null, "asked": true }
  ],
  "you": { "invitations": "on", "asked": ["<userId>"] },
  "on": [
    { "gameId": "...", "title": "Second Breakfast", "rows": 3, "cols": 3, "mask": ["..#", "...", "#.."],
      "startedBy": "<userId>", "startedAt": "2026-12-22T20:00:00.000Z", "here": ["<userId>"], "inRoom": false, "slop": null }
  ],
  "making": [],
  "lastSolvedAt": "2026-12-22T19:41:00.000Z"
}
```

A solved puzzle in `games` is `{gameId, title, rows, cols, mask, completedAt, seconds, by, others, open, slop, canRemovePuzzle}`. `by` is which of the crew's people had a seat in the room when it was solved, `others` how many others did, and `open` whether the caller has a seat and can go in. `seconds` is `stats.activeSolveSeconds`, or `solveTimeSeconds` where that is absent (section 4), or null. `canRemovePuzzle` is whether the caller may take it out of the crew ("Taking a puzzle out"). Absent reads as false.

**Puzzles laid out.** A crew's solved puzzles lie round its table, each a stone as large as it is, in the colours of whoever solved them. `GET /crews/{id}/tiles` is for everyone in the crew, for puzzles they had no seat in too, so it holds colours, squares and an order and never a letter (INV-6).

```json
{
  "tiles": [
    { "number": 12, "at": { "x": 1, "y": -2 }, "stone": { "x": 12, "y": -8 }, "gameId": "...", "title": "Second Breakfast", "rows": 3, "cols": 3, "mask": ["..#", "...", "#.."],
      "completedAt": "2026-12-22T19:41:00.000Z", "seconds": 412, "by": ["<userId>"], "others": 1, "open": true,
      "people": [ { "userId": "<userId>", "slot": 0 }, { "userId": null, "slot": 7 } ],
      "squares": [0, 0, null, 1, 0, 0, null, 1, 1], "order": [1, 0, 3, 4, 5, 7, 8],
      "lead": { "kind": "closer", "by": [0], "cell": 8 } }
  ],
  "places": [ { "x": 0, "y": 1 }, { "x": 1, "y": -2 } ],
  "stones": [ { "number": 1, "gameId": "...", "x": -7, "y": 12, "cols": 15, "rows": 15 }, { "number": 12, "gameId": "...", "x": 12, "y": -8, "cols": 3, "rows": 3 } ],
  "nextBefore": 12
}
```

- `stone` is where the tile lies as a stone of its own size. A square of a crossword is one unit, the same for every puzzle, so a mini is a small stone and a Sunday a large one. `x` grows to the right and `y` toward the reader; the middle of the table's own square is `0, 0`; `stone` is the tile's top left square, and it is `cols` by `rows` squares. The table keeps the squares within 11 of the middle, and between two stones is at least one empty square, which is where the joint is drawn.
- `stones` is every tile as a stone, on every page and in the order of their numbers, so an app draws the whole at once and fills in the colours as pages come.
- A crew's stones are always where the rule lays its solved puzzles from nothing, one after another in the order they were solved: by `completedAt`, and by `gameId` between two at one moment (`vectors/crews/stones.json`, `solved`). The server alone works a place out and keeps it. A puzzle is laid the first time anyone in the crew asks after it is solved. One solved before others that joins the crew late takes its place among those of its time, and each one solved after it is laid again; one taken out lets those after it close up. Those solved before it do not move. A floor that was laid another way is put right the next time anyone asks.
- `number` counts from 1 in that same order and leaves none out (`vectors/crews/numbers.json`), so the highest is the last one solved, whenever each joined the crew. A puzzle that joins late has each one solved after it counted one higher, and one taken out has each counted one lower. `before` counts as the answer it came with did.
- The `gameId` of a stone is the puzzle it is. Puzzles of one size take each other's very places, so an app that reads the first page again keeps nothing by number or by place alone: a puzzle it holds is still there when the stone of its number lies where it did and has its `gameId`. An app whose next page says another stone for a number it holds reads again what it lacks. `gameId` is additive: where it is absent, or null, the place alone tells.
- `stone` and `stones` are additive. Absent, or null, reads as a server that has none, and an app then draws no floor.
- `at` and `places` are the same for an app from before stones: one square of a grid to each tile, whatever its size, with the table's at `x: 0, y: 0`, and `places` in no order (`vectors/crews/places.json`). A puzzle is given its square when it is first laid, and that one never changes.
- `people` are those who first placed a square, in the order of their first one. `userId` is null for someone with no chair in the crew now, who is not named; two of them are two entries, and so are two people who wore one colour. `slot` is the colour they wore in that room, not the one they have in the crew today, and null when nothing says what it was.
- `squares` has one entry for each square, row by row: an index into `people`, or null for a black square and for a square nobody is known to have placed. `order` is the squares in the order they were placed. Both are the `owners` and `sequence` of `GET /games/{id}/analysis`, without its times (`vectors/crews/painting.json`).
- `lead` is the rarest title of the room, the last in `titles.reveal` of `GET /games/{id}/picks`, or null when it earned none. `kind` is that title's; `by` is who it is for, as indexes into `people`, empty for a moment of the whole room; `cell` is the last square of what they did, or null for a title with no squares. Someone it is for who placed no square is put at the end of `people`. There is no line and no clue in it, since those are for people who were there. An app stands the title's animal on the tile, one of each kind (`vectors/crews/standing.json`), and leaves out a kind it does not know. Additive: absent reads as null.
- `title`, `mask`, `by`, `others`, `seconds`, `completedAt` and `open` are those of `games`.

**People and chairs.** `people` are the people in the crew and the people asked into it who have not come in, `asked: true` and `joinedAt: null`. Each has a chair, and there are at most twelve. A question holds its chair until its person joins or the question is taken back, whatever they pressed. The order is when each chair was set: when its person was asked, or came in without being asked; an answer does not move it. Each app draws the reader's own chair at the foot of the table and the rest round it in that order. `you.asked` is the people the caller asked who have not come in, whose questions the caller can take back; nobody else is told who asked whom. `canRemove` is whoever has been in longest, by `joinedAt`: the maker, until they leave. `madeBy` may name someone who has left. `vectors/crews/table.json` pins all three.

**Colours.** `slot` is the person's colour in this crew, 0 to 11 in the identity roster, and never a colour value. It is chosen when their chair is set, among the crew's other chairs: the last colour they chose if it is free there, else section 4's rule. They keep it for as long as they have a chair, unless they choose another in one of the crew's games (section 12g). A crew made from a room takes the colours that room gave these people. A room started for a crew gives its people these colours first and spreads anyone else around them; the people not in the room yet keep theirs waiting (`vectors/identity/room-colors.json`, "given first").

**Names.** `name` is null until somebody names the crew. Then it is 1 to 40 characters by the display name's rules (section 12): the same canonical form, `NAME_TOO_LONG` and `NAME_INVALID`; an empty one is null. A crew with no name is called by its other people, as each reader sees them, so the server sends null and never a made-up name. `vectors/crews/names.json` pins which names are said and when the rest are counted.

A person is called by the name they chose, whole, on every screen, in every notification and on every page, the ones somebody signed out can read included. Nothing cuts a name at a space: where there is too little room a layout wraps the name, or ends it in an ellipsis by width. The one exception is the back of a solved puzzle, which is an inch wide: where whole names do not fit there, the last word of every name becomes its first letter before any name is cut (`design/crews/LONG-PLAYER.md`). Two people of one name are both called by it. A null name reads "Someone". The letter on a face is the name's first character (`names.json`, `initial`).

**Making a crew.** Without `people` the crew is its maker alone, with a link. To ask anyone, the request names a finished room, `fromGameId`, and people. The caller and each of them must have a seat in it (`NOT_TOGETHER`, also for a room that does not exist), and it must be completed (`GAME_NOT_FOUND`); otherwise nothing is written. A person can be asked only this way and by "Adding people" below, so nobody can be asked by a stranger. Guests cannot be in a crew: one named in `people` is left out, and the answer shows who was asked. Each of the others gets one question.

- The room becomes the crew's first puzzle, if no crew has it and the caller solved it ("Adding a puzzle"). A game belongs to one crew or none.
- When the caller already has a crew with exactly these people at its table, that crew is answered, `200`, with this room among its puzzles, and nobody is asked again. A crew of one is never matched this way.
- When the caller has an open question that was asked at this room, or one into the room's own crew, nothing is made: `409 CREW_KEPT` with that crew's `crewId`. Two people press at one finish, and the second is shown the first one's crew. Someone who is in the room's crew has no such question, and making another is their choice: the crew is made and the room stays where it is. When the room belongs to a crew that did not ask the caller, their crew is made too, the room stays, and the answer does not mention the other crew.

**Adding people.** `POST /crews/{id}/people` asks people from a finished room into a crew that exists, by the rules of making one. The caller must be in the crew (`CREW_NOT_FOUND`, before anything is said about the room). The caller and each person named must have a seat in the room (`NOT_TOGETHER`), and it must be completed (`GAME_NOT_FOUND`). Then:

- Someone with a chair in the crew already, asked or in, is not asked again, and that is not an error. So a second press changes nothing, and neither does a second person who adds the same people at the same moment.
- A guest, and someone who was removed from this crew, are left out. The answer shows who was asked and gives no reason for anyone who was not. Someone who left can be asked.
- When the rest are more than the free chairs, nobody is asked: `CREW_FULL`.
- Each gets one question, with the colour the room gave them where the crew has it free. "Asked again" below holds.
- The room becomes one of the crew's puzzles, as below. `people` may be empty, and then that is all that happens.

**Adding a puzzle.** A solved puzzle of no crew becomes a crew's when somebody makes a crew from its room or adds people from it, and by `POST /crews/{id}/people` with `people` empty and nothing else. Whoever does it must have solved it: they had a seat other than a spectator's when it was completed. Somebody who took their seat later can still ask the people of the room into a crew, and the puzzle stays where it is; with `people` empty there is nothing left to do, and the answer is `NOT_TOGETHER`. Nobody is notified, and nobody in the room changes colour. Everyone in the crew, now and later, sees who filled which square, and no letter ("Puzzles laid out").

- `puzzleIn` is the crew that has the puzzle once this is done, as `crew` of `GET /games/{id}` would say it to the caller. Of two people who add one puzzle to two crews at once, the first has it. The second is answered `200` with the first one's crew in `puzzleIn` if they are in that crew, and with null if they are not: they learn that the puzzle was not added, and nothing about a crew. It is null too when no room was named.
- A crew that has ended holds nothing: a puzzle it had can be added to another.
- An app says so whenever a puzzle joins a crew, whatever was pressed to do it, and says so when it did not.
- `puzzleIn` is additive. Absent, the server does not say, and an app can read `GET /games/{id}` again.

**Taking a puzzle out.** `DELETE /crews/{id}/games/{gameId}`. `vectors/crews/removing.json` pins who may: for a puzzle that was added, anybody in the crew who solved it; for one the crew started, or was invited to midway, only whoever started it, while they are in the crew. It may be solved, closed or still being solved. An app asks nobody else to try: `canRemovePuzzle`, on `crew` of `GET /games/{id}` and on a solved puzzle in `games`, says whether the reader may.

- The room goes on with no crew. Everyone who came in keeps their seat, whichever way they came, and nobody in the room changes colour.
- The crew's invitations to it that nobody had answered end without a word, and Join on one is `409 INVITATION_ENDED` with `how: "withdrawn"`. An invitation that ended this way has not gone by, and is not one of the last three ("Quiet").
- Nobody is told, then or later. No answer says that a puzzle was in a crew, or who took it out.
- Its place is given up. The other puzzles stay where they lie.
- It can be added again, to the same crew or another, and is then a new puzzle there, laid last and counted by the day it was solved. It counts as added from then on, also where the first crew had started it.
- A crew can be invited to it again while it is being solved ("Inviting a crew midway"), the same crew or another.
- A start still counts towards the crew's day ("Limits and errors") after its puzzle was taken out, by the invitations it sent. One that another crew was given since counts there.
- Two people who take it out at once are both answered `204`. So is somebody whose Undo comes after the puzzle was taken out by another and added to another crew: it stays there, since the request names the crew.

**At a finish.** A finish offers the crew that the people who solved the puzzle are, or nearly are, before it offers to make one (`vectors/crews/nearest.json`). A room's own crew comes first, for someone in it. Then **a crew that everyone who solved is in**, however many of it were not there. Otherwise **a crew is near when more people are in both the crew and the room than are in only one of them**. Of several, it is the crew with the fewest differences, then the one that played last. A spectator did not solve, and so no guest did. Someone asked who has not answered is neither missing nor new. An app works this out from `GET /crews` and the room's own people, so the server tells nobody anything for it, and someone who is not in the room's crew still sees nothing of it. Whoever is new can be added there, and then the crew's next puzzle follows. Making a separate crew is the last choice where somebody is new, or where some of the crew were not there and the room is not that crew's. New game after a finish starts with the same crew chosen.

Before that, and for as long as the room has no crew the reader knows of, a finish offers to add the puzzle to a crew: **every crew the reader is in where at least two of the people who solved are in it, the reader one of them** (`vectors/crews/offered.json`). The fewest differences come first, then the order of `GET /crews`. Friends beside the two change nothing. A spectator does not count, nor does somebody whose `joinedAt` is after the puzzle's `completedAt`, and one person alone is offered nothing. The app names the crew on the button and says who in it was not there, since they will see who filled which square; with nobody missing it leaves that out. This is wider than being near, so people who share a crew are not asked first to make another. When exactly a crew solved, choosing its next puzzle adds this one too, and says so, unless the reader has just taken it out.

**The link.** `https://crossy.party/crew/{token}`, whole, as `link`. `token` is 128 random bits as 22 characters of base64url (`^[A-Za-z0-9_-]{22}$`). Only the page and a new link's answer carry it. One link works at a time; a replaced one is remembered, so that its reader is told so. A crew that has ended has no link. `GET /crews/link/{token}` answers anyone who holds it with the crew's `name`, the name and `slot` of the people in it, and whether every chair is taken: no ids, no pictures (a picture's address can be made from an email), and nobody who has only been asked. `name` is the whole display name, null for none. `firstName` is `name` again, for app builds from before `name` was sent; a client reads `name`, and `firstName` only where a server sends no `name`. A link preview names nobody. `POST /crews/join` checks, in order: the token (`CREW_LINK_NOT_FOUND`, `CREW_LINK_REPLACED`), already in (`200`), removed from this crew (`403 DENIED`), how many crews the caller is in (`CREW_LIMIT`), and a free chair (`CREW_FULL`). Someone with an open question sits in the chair it holds.

**Leaving, removal and the end.** Rooms are not touched by any of these: whoever has a seat in one keeps it. Someone who leaves can come back by the link. Someone removed cannot, and is told once, at home. Either way their unanswered invitations from the crew end without a word. Deleting an account leaves every crew. When the last person leaves, the crew has gone: its open questions say so once, and its rooms go on without it.

### Starting a puzzle

`POST /games` (section 12) takes an optional `crewId`. The caller must be in the crew (`CREW_NOT_FOUND`). The game, the host's seat and the invitations are written together, with the crew's colours. The answer is the usual one: how many people were asked is not in it, because a number would say who is muted. The same person starting the same puzzle for the same crew again within a minute is answered with the first game, `200`.

Who is asked (`ask` in `vectors/crews/quiet.json`):

- each other person in the crew, unless they have muted it or it is quiet for them;
- a person asked into the crew who has not answered: once, for one puzzle. Someone who said Not now to the crew: never.

**Quiet.** When the last three invitations from a crew have gone by without a person, the next is not written and the crew goes **quiet** for them. An invitation has gone by when they said Not now to it, or a day has passed and they are not in the room. A puzzle that is already solved has not gone by before that day is over, so three short ones in an evening do not silence someone who is asleep. Joining any of the crew's puzzles, by any door, starts invitations again, and so does turning the switch on; both count from that moment. Joining does not undo mute, which was a choice.

**Nobody else is told.** `you.invitations` is `on`, `muted` or `quiet`, about the caller alone. No answer, error or count tells anyone that someone else has muted a crew, that it is quiet for them, or that they pressed Not now. A person who pressed Not now to a crew is `asked: true`, like one who has not looked. When somebody came into a crew and left it is kept once they have gone (DESIGN.md D43), and no answer to anyone carries it.

### Inviting a crew midway

`POST /crews/{id}/games/{gameId}/invite` invites a crew to a puzzle that is already being solved. The puzzle is the crew's from then on, as one the crew started is: it is `on` the crew's page, anyone in the crew can come in until it is solved, and it is laid with the rest once it is. A game belongs to one crew or none.

It is decided under the room's lock and then the crew's, in this order:

1. The caller is not in the crew: `CREW_NOT_FOUND`, before anything is said about the room.
2. The caller has no seat in the room, or there is no such room: `NOT_TOGETHER`. A spectator has a seat.
3. The room has a crew: `200`, and nothing is written. `puzzleIn` says which, for a caller who is in that crew. It is null for one who is not, who learns that the crew was not invited and nothing about another. So a second press, and a second person who invites the same crew at the same moment, are answered as the first was. A crew that has ended holds nothing.
4. The room's host is not in the crew: `NOT_TOGETHER`. Otherwise people the host has never met would come in, and the host may not be told that there is a crew. Somebody who has been asked into the crew and has not answered is not in it.
5. The puzzle is over: `GAME_ENDED`, with `how`.
6. The crew or the caller has started too many: `RATE_LIMITED`. It counts as a start for both ("Limits and errors"), for the crew on the day the crew was invited, whenever the room was made.

**Who is asked** is the rule of a start, for each person with a chair who has no seat in the room and was not removed from it by its host. The answer does not say how many were. Everyone in the crew who has a seat has come into one of the crew's puzzles, which starts invitations again for them ("Quiet").

**One invitation for a puzzle and a person.** The invitation is `kind: "puzzle"` and in every way a start's. `askedBy` is whoever started the puzzle, who is in the crew, and not whoever pressed: every app says "Maya started Tuesday Mini", and that is true. `askedAt` is when the crew was invited. When a puzzle was taken out of a crew and a crew is invited to it afterwards, the same one or another, a person with an invitation that ended by that has the same invitation back, with its id, for the crew that is invited now. It is not sent to their phone a second time, one that was put aside stays put aside, and Not now to it is still Not now.

**Nobody in the room changes colour.** Someone who comes in afterwards has the colour they have in the crew if nobody in the room wears it, and the crew's people who are not in the room keep theirs waiting (section 12g). From then on choosing a colour in the room chooses it in the crew too.

**Which crews an app offers** (`vectors/crews/inviting.json`): while the puzzle is being solved and the room has no crew the reader knows of, each crew that the reader and the room's host are both in, in the order of `GET /crews`, where somebody with a chair has no seat in the room. The app names the crew on the button. It holds the request for as long as it holds a leaving, with Undo, and sends it at once when it may not be there later; the server knows nothing of that. It says so when the crew was invited, and when it was not. Others in the room see that the puzzle has a crew when their app next reads `GET /games/{id}`.

**How full the board is.** `game.filled` on a puzzle's invitation, a start's too, says about how much of the board holds something now: `quarter`, `third`, `half`, `twoThirds`, `threeQuarters` or `nearly`, and null where there is too little to say, and once the puzzle is over (`vectors/crews/filled.json`). It is the board as the session last wrote it, which may be 5 seconds old. A letter that is wrong counts as one that is right, and a full board is `nearly`, so it says nothing of whether a letter is right (INV-6). It is a word and not a number so that the list, and its `ETag`, change six times in a solve and not at every letter. Additive: absent, or a word an app does not know, reads as null, and the invitation is then an ordinary one. A notification does not say it.

### A puzzle being made

Asking Slop for a puzzle can name a crew: `POST /slop/rooms` with `crewId` (section 12e). The crew is asked when the puzzle is asked for, not when it is ready, so whoever is about can be there for the wait. The caller must be in the crew (`CREW_NOT_FOUND`). Who is asked is the rule above, and the invitations are written in the ask's transaction. The answer is the usual `SlopWait`, which does not say how many were asked. The waiting room is the crew's for good, and the game it becomes is too, unless it is taken out ("Taking a puzzle out"). Another try in the same waiting room asks nobody again.

**One invitation, from the wait to the game.** It is written with the waiting room and no game, as `kind: "wait"`. When the puzzle lands the same invitation is given the game, and from then on it is `kind: "puzzle"`, with the same id, and everything this section says of a puzzle's invitation is true of it. The game is the crew's, with the crew's colours, and everyone in the waiting room is seated in it (section 12e, "The turn into a game").

```json
{ "invitationId": "...", "kind": "wait", "askedAt": "2026-12-24T20:00:00.000Z", "toast": true, "fromGameId": null,
  "askedBy": { "userId": "...", "name": "Maya", "inCrew": true },
  "crew": { "crewId": "...", "name": "Sunday crew", "people": [] },
  "game": null,
  "wait": { "waitingRoomId": "...", "size": 15, "level": "medium", "words": null, "here": ["<userId>"] } }
```

- `words` is what a friend in the waiting room reads (section 12e, "Words"): null until Slop has read the words and passed them, and always when they are kept. The invitation then says who is making a puzzle, and not what about. It has no title and no pattern: those are the waiting room's, for whoever comes in.
- `here` is which of the crew's people are in the waiting room now, by section 12e's `here`. It is never null.
- `wait` is null on the other two kinds.

**No puzzle, no word.** While the waiting room has no game and no ask running, its invitations are in no list, and Join answers `409 INVITATION_ENDED` with `how: "neverMade"`. Nothing is written: another try in the same waiting room lists them again, with the same ids and no second notification. A waiting room closed because its asker deleted their account has no ask running.

**The rules above, for a puzzle being made.**

- Mute, quiet, and "a person asked into the crew: once, for one puzzle" are decided when the puzzle is asked for. For that person this is their one puzzle, and it holds back their question as a puzzle does ("One start, one card").
- Not now keeps it in `passed` until it is over, as for a puzzle.
- An invitation to a puzzle that was never made has not gone by, and is not one of the last three ("Quiet").
- Coming into the waiting room is coming into one of the crew's puzzles: it is `joined`, and starts invitations again.
- Where it shows is where a puzzle's invitation shows (`vectors/crews/placement.json`).

**Joining.** `POST /invitations/{id}/join` decides as for a puzzle, under the crew's lock and then the waiting room's. While the puzzle is being made the person comes into the waiting room, as one of its `people`, and the answer is `200 {waitingRoomId}`. Once it has landed the answer is `200 {gameId, role}`. `POST /crews/{id}/slop/{waitingRoomId}/join` is the same for someone in the crew with no invitation: `404 SLOP_NOT_FOUND` when the waiting room is not this crew's, and `409 SLOP_OVER` with `how: "neverMade"` when it has no game and no ask running. Once it has a game, it answers as `POST /crews/{id}/games/{gameId}/join` does.

**The crew's page.** `Crew` gains `making`, the crew's puzzles being made, newest first: `{waitingRoomId, askedBy, askedAt, size, level, words, here, inRoom}`. `askedBy` is a user id, `words` and `here` are as on the invitation, and `inRoom` says the caller is in the waiting room. A waiting room with no ask running is not listed. A puzzle in `on` and in `games` gains `slop`: section 12e's `{askId, level, askedBy, words, wordsPrivate}` for this reader, or null for a puzzle Slop did not make. So who asked, and the words where they may be shown, stay with the crew's puzzles after the game.

**The notification** says who is making a puzzle and never what about, since it is sent before Slop has read the words: "Maya Lindqvist is making a puzzle", and under it the crew's name when it has one. Its payload has `kind: "wait"` and `waitingRoomId` in place of `gameId`, and its category is `WAIT_INVITATION`, whose two buttons are Join and Not now. iPhone builds from before it know neither, so they show its words with no buttons, and pressing it opens the app and nothing more; their home lists the invitation once it is a puzzle. Nothing is sent when the puzzle lands. It is worth delivering for four hours, as a puzzle's is.

### The states of an invitation

An invitation is to a puzzle (`kind: "puzzle"`), to a puzzle being made (`kind: "wait"`, "A puzzle being made" above), or to the crew itself (`kind: "crew"`, a question). What is stored is what a person did. That a puzzle is solved, or that they came in by another door, is read each time. The first that fits, top to bottom:

| State | When | Where its person sees it |
| --- | --- | --- |
| joined | they are in the room, the waiting room, or the crew, by any door, or have been | nowhere |
| done | the question was taken back, or they left the crew or were removed from it, or the room's host removed them from the room, or the puzzle was taken out of the crew | nowhere |
| done | a puzzle being made, whose waiting room has no game and no ask running (`neverMade`) | nowhere |
| ended | the puzzle was solved (`solved`) or closed (`closed`), or the crew has gone (`crewGone`), and they had not said Not now or been told | home, once |
| done | the same, and they had | nowhere |
| passed | they said Not now. A puzzle: until it is over. A question: for 30 days | home, below the rooms |
| done | a question 30 days after Not now | nowhere |
| waiting | anything else, for as long as it takes | home, first; elsewhere a toast until it is put aside; the count |

`vectors/crews/state.json` pins the table, its edges, and the three rules that follow.

**One start, one card.** Making a crew and starting its next puzzle can be one press, and that is one card. A question is held back, and is in no list, while a puzzle of the same crew waits for this person, and while they are in one that is still being solved: the question comes at its finish, not over the board. For someone who has not answered the crew, Not now to its puzzle is Not now to the crew too, and Undo brings both back.

**Asked again.** A question not answered with Join holds back the same person's next question to them, from any crew, for 30 days. The person asking sees the chair as asked, and is not told.

**Joining.** `POST /invitations/{id}/join` decides under the crew's lock, in this order: already in, the same `200` as the first time; removed from the room by its host, `403 DENIED`; taken back, or they have left or been removed since, `409 INVITATION_ENDED` with `how: "withdrawn"`; over, `409 INVITATION_ENDED` with `how` `solved`, `closed` or `crewGone`, and no membership is made (INV-6); a question when they are in twenty crews, `422 CREW_LIMIT`; otherwise they come in, seated as section 12's join seats a full account. Not now is not in the way of Join, and nor is the end of its 30 days: the chair is still theirs. `POST /crews/{id}/games/{gameId}/join` is the same for someone in the crew with no invitation, and `GAME_ENDED` carries `how`. The session makes completion durable before anyone is told of it (INV-3), so a join that reads "not finished" is a join in time.

**Marks.** `passed` is Not now and `waiting` undoes it. `aside` says the toast was put away or the card seen, on any device; it is not an answer. `told` says that home has said an invitation is over. A mark that no longer means anything is `204` and changes nothing: `told` on one that is not over, or any mark on one that is joined or done.

### The list

`GET /invitations` is one read for home, the toast and the count.

```json
{
  "waiting": [
    { "invitationId": "...", "kind": "puzzle", "askedAt": "2026-12-22T20:00:00.000Z", "toast": true, "fromGameId": null,
      "askedBy": { "userId": "...", "name": "Maya", "inCrew": true },
      "crew": { "crewId": "...", "name": "Sunday crew", "people": [] },
      "game": { "gameId": "...", "title": "Second Breakfast", "rows": 3, "cols": 3, "mask": ["..#", "...", "#.."], "here": ["<userId>"], "filled": "third" } }
  ],
  "passed": [],
  "ended": [],
  "notices": []
}
```

- Each list is newest first by `askedAt`. `passed` holds the newest 20. `crew.people` is as in a `Crew`; it is empty here for length.
- `game` is null on a question and on a puzzle being made, and `wait` is null but on one. `askedBy` is null when that account is gone; `inCrew` is false when they have left.
- `game.filled` is how full the board is ("Inviting a crew midway").
- `toast` is true until the invitation is put aside or seen. A `passed` row has `keptUntil`, null for a puzzle.
- An `ended` row has `how`. With `solved`, `solve` is `{seconds, by, others}` as above. With `closed`, `closedBy` is the room's host when they are one of the crew, else null.
- `fromGameId` is for someone who is not in the crew: the finished room their question was asked at, on the question and on the crew's puzzle for them, so a finish that is still on screen can show what follows it. Once they have played one of the crew's puzzles, the question names the last of those instead, and so comes back at its finish. For someone in the crew it is null.
- `notices` are said once and are not invitations: `{kind: "quiet", crew}`, and `{kind: "removed", crew: {crewId, name}}`, which names nobody. `PATCH /crews/{id}/me` with `seen` answers each.
- The answer has an `ETag`, `Cache-Control: private, no-cache`, and is `304` to a matching `If-None-Match`.

**When to ask.** An app asks while its person is looking at it, whether or not their phone is sent notifications (below): every 30 seconds, and at once on coming back to it, on coming back online, on a change of screen and after any answer. For the first three minutes of a finish it asks every 10 seconds, since that is where the others are being asked. A phone asks nothing from the background. The website asks from a hidden tab too, seldom, so that its title can say that something waits: every 2 minutes for the first hour that the tab is hidden, with the `ETag`, and then not until somebody looks at it. It does so for a full account only, and of several tabs in one browser one asks. An app asks only when `features` names `crews`, so an account with nothing to do with crews asks nothing.

**Where an invitation shows.** Three apps would answer this three ways, so `vectors/crews/placement.json` answers first. Home shows everything, the waiting ones first. Any other page shows one toast that stays until it is pressed. A board shows only the count. A finish shows the one invitation that follows it. A card that arrives while home is on screen does not move the page under a finger.

**Who is in the room.** `here` is which of the crew's people have the room open now, as the session last said, and nobody else in the room is mentioned. The answer may be 5 seconds old. **Null is not nobody:** the API could not find out, and a client then says nothing about who is there.

### Notifications

A person's phone can show an invitation while the app is not in front: an iPhone, which Apple reaches, or an Android phone, which Google reaches through Firebase. So can a browser, which its maker reaches ("In a browser" below). The list stays the truth: a notification is one of its rows said once, and everything it can do is a route above. What follows holds for all of them unless it names one.

| Route | Who | Behavior |
| --- | --- | --- |
| `POST /devices` | full account | `{token, environment}` for an iPhone, `{token, platform: "android"}` for an Android phone, `{token, platform: "web", keys: {p256dh, auth}}` for a browser: send this account's notifications to this device; `204`, the same again |
| `POST /devices/forget` | public | `{token}`: send this phone or browser nothing, a room it follows (section 12a) included; `204`, also when it is not known |

**Devices.** A body with no `platform` is an iPhone's: `token` is what Apple gave the app for this phone, as lowercase hex, 32 to 512 characters, and `environment` is `sandbox` or `production`, as for a Live Activity (section 12a). With `platform: "android"`, `token` is the Firebase installation ID the app was registered under, 1 to 512 visible ASCII characters and otherwise opaque, and there is no environment. A browser's body is below. Anything else is `400 VALIDATION`, another `platform` included. `vectors/crews/devices.json` pins both bodies. An app registers on every sign-in, on every launch while signed in, and whenever it is given another token, and only once its person has allowed notifications. One token belongs to one account: registering it for another moves it. An account keeps its ten newest. The ten are counted together, whichever kind they are. A token is forgotten on `forget`, when its account is deleted, and when Apple or Google says that it is gone.

`forget` takes no bearer because an app often signs out when it no longer has one, and a phone that is signed out must go quiet. The token is what allows it: only the phone, this server and the company that carries the notification have it, and all it can do is stop. An app that could not send it keeps it and sends it later, and drops it once the same phone has registered again. A token is in the body and never in an address, which proxies write down.

**What is sent.** One notification for each invitation, once, to each of its person's phones, after the invitation is written and only if it is. So nothing is sent to someone who has muted the crew or for whom it is quiet, there are no reminders, and what is said about nobody else being told holds here too: no answer, count or error to the person who started says who has a phone. The invitation has to be `waiting` in its person's own list when it is sent, so one that is held back is not sent. A question waits 15 seconds first. Making a crew and starting its next puzzle is one press, and that puzzle then holds the question back; and somebody still looking at the finish has seen it by then, which is `aside`, and is not told twice.

A notification can fail to arrive and nothing says so to anyone. It is sent after the answer to the person who started, and never delays or fails starting a puzzle, making a crew or adding people.

**What it says.** A puzzle: "Maya Lindqvist started Tuesday Mini", and under it the crew's name when it has one. A question: "Maya Lindqvist invited you to Sunday crew", with nothing under it. The words are the copy catalog's, in English, and are the app's own for the same invitation. `vectors/crews/notification.json` pins the rest: the payload, the category `INVITATION` for its two buttons, `thread-id` the crew, `apns-collapse-id` the invitation, and when it is no longer worth delivering, four hours after a puzzle was started and a day after a question. It never sets a number on the app's icon.

**An Android phone is sent data and draws the notification itself.** The message has `data` and no `notification`, so the app decides what is shown and which buttons it has. `data` is flat and all text: `about` is `invitation`, then `id`, `kind`, `crewId`, `gameId` or `waitingRoomId`, `title`, and `body` when there is a second line (`madeAndroid` and `readAndroid` in the same file). An app does nothing with an `about` or a `kind` it does not know. It is sent at high priority, and with a time to live that ends when the notification is no longer worth delivering. It has no `collapse_key`, since Firebase keeps at most four of those for a phone: the app shows one notification for each invitation by its `id`, however many messages arrive.

**What Apple and Google are sent.** A browser's maker carries the same and cannot read it. For an invitation, a person's name, a puzzle's title, a crew's name, and three ids. For an ask (section 12h), a person's name, the room's id, and the name and the words of the one clue somebody asked about. That is the only clue either is ever sent. Neither is ever sent a letter from a board, a pattern of a word or a room's invite code (INV-6), an address, a picture or anyone's answer. Nothing of it is logged: a failure is a code and a count, with no token, name or title.

**On the phone.** Join and Not now, on the notification, are `POST /invitations/{id}/join` and `PATCH /invitations/{id}` with `passed`. Pressing the notification of a puzzle joins it and opens the room, and of a question opens the invitation. One that is over says so in the app (`INVITATION_ENDED`). An app in front shows its own invitation and no banner. Answering on one device sends nothing to the others: each app takes away the notifications whose invitations no longer wait when it next comes to the front. Swiping one away is not an answer and tells the server nothing.

**In a browser.** A browser that its person has allowed is given an address at its maker and two keys (a `PushSubscription`, RFC 8030 and 8291). `POST /devices` takes them with `platform: "web"`: `token` is the address, `keys.p256dh` and `keys.auth` the keys, as the browser gives them. A server where notifications in browsers are off answers `400 VALIDATION`, as one from before them does. A browser belongs to one account as a phone does, and is forgotten when a phone would be.

- An account keeps its ten newest browsers, counted apart from its ten phones, so a browser never pushes out a phone.
- A new address can be unknown to its own maker for some seconds. So one registered in the last ten minutes is not forgotten when its maker says that it is gone: it is sent to again a few seconds later, twice at most.
- `GET /me` has `phoneNotified`, whether the account has a phone registered. The website does not offer to tell somebody in a browser what their phone tells them already.

- The server calls the address, so it takes one of the makers' and no other: `https`, a host that is `fcm.googleapis.com` or is under `push.services.mozilla.com`, `push.apple.com` or `notify.windows.com`, then a path. It has no port, no user or password and no fragment, is visible ASCII with no backslash, has its scheme and host in small letters, and is 2,048 characters at most. The session reads it again before it calls it, and follows no redirect.
- `p256dh` is a point of P-256 written whole, 65 bytes, and `auth` is 16 bytes. Both are base64url with nothing at the end to fill them up.
- `forget` takes the address. A browser's is a `token` of up to 2,048 characters where a phone's has 512.

It is sent the same notifications as a phone, in the same words, sealed for that browser (RFC 8291), so its maker carries what it cannot read. The message is the declarative form that Safari can show by itself, and one shape for every browser (`vectors/web-push/notification.json`):

```json
{
  "web_push": 8030,
  "notification": {
    "title": "Maya Lindqvist started Tuesday Mini",
    "body": "Sunday crew",
    "navigate": "https://crossy.party/",
    "tag": "a1000000000040008000000000000001",
    "silent": false,
    "data": { "about": "invitation", "id": "<invitationId>", "kind": "puzzle", "crewId": "<crewId>", "gameId": "<gameId>" }
  }
}
```

`tag` is the invitation's id with no hyphens, and the request's `Topic` is the same, so one invitation is one notification. `body` is absent when there is no second line, and a title is cut at 300 characters and a body at 200, so that any message fits in the 4,096 bytes every maker takes. `data` is what an Android phone is sent but for the words: a page does by it what a phone does ("On the phone"). `navigate` is where a press leads when nothing on the page's side has handled it: home, which has every invitation and every ask on it, since a room does not open for somebody who has not come in. It is sent with `Urgency: high`, and with a `TTL` that ends when it is no longer worth delivering.

### What changes elsewhere

- **`GET /me`** names `crews` in `features` for anyone who is in a crew or has been asked into one, whatever their flag says, and for anyone whose flag is on. Only `POST /crews` asks for the flag. Otherwise someone could be asked and never see it.
- **`GET /games`** rows gain `crew`, `{crewId, name}`, and **`GET /games/{id}`** gains `crew`, `{crewId, name, people, canRemovePuzzle}` ("Taking a puzzle out"; absent reads as false). Both are null for a room of no crew, and for a member of the room who is not in its crew: they are not told that there is one.
- **`POST /games`** takes `crewId` ("Starting a puzzle"), and **`POST /slop/rooms`** takes it too ("A puzzle being made").

All additive (section 14). A crew's room is an ordinary room to an app that knows nothing of crews.

### Limits and errors

A crew has at most 12 chairs and a person is in at most 20 crews. Past a rate limit the answer is `429 RATE_LIMITED` with `Retry-After`. Limits by the day are counted from what is stored; the rest are per instance, as in section 12b, whose rule for a client IP applies.

| what | keyed by | limit |
| --- | --- | --- |
| `POST /crews` | user | 10 a day |
| `PATCH /crews/{id}` | user | 20 per 10 minutes |
| `POST /crews/{id}/link` | user | 10 an hour |
| `POST /crews/{id}/people` | user | 30 an hour |
| `DELETE /crews/{id}/games/{gameId}` | user | 30 an hour |
| `GET /crews/link/{token}` | client IP | 60 per minute |
| `POST /crews/join`, `POST /crews/{id}/games/{gameId}/join`, `POST /crews/{id}/slop/{waitingRoomId}/join`, `POST /invitations/{id}/join` | user | 30 per minute, together |
| `POST /games` and `POST /slop/rooms` with `crewId`, `POST /crews/{id}/games/{gameId}/invite` | user | 10 an hour, together |
| the same | crew | 20 a day, together |
| `POST /devices` | user | 30 an hour |
| `POST /devices/forget` | client IP | 60 per minute |

Section 12's error body, `{error, message}`, with these codes added:

| Code | HTTP | Meaning |
| --- | --- | --- |
| `CREW_NOT_FOUND` | 404 | no such crew, or the caller is not in it |
| `CREW_LINK_NOT_FOUND` | 404 | no crew has this link, or it has gone |
| `INVITATION_NOT_FOUND` | 404 | no such invitation of the caller's |
| `CREW_KEPT` | 409 | the caller has been asked into a crew at this finish; carries `crewId` |
| `GAME_ENDED` | 409 | the puzzle is over; carries `how`, `solved` or `closed` |
| `INVITATION_ENDED` | 409 | there is nothing to join; carries `how`: `solved`, `closed`, `crewGone`, `withdrawn` or `neverMade` |
| `CREW_LINK_REPLACED` | 410 | someone in the crew made a new link |
| `NOT_TOGETHER` | 422 | someone named, or the caller, has no seat in that room; or nobody is named and the caller did not solve it; or the host of a room a crew is invited to is not in the crew |
| `CREW_FULL` | 422 | every chair is taken |
| `CREW_LIMIT` | 422 | the caller is in twenty crews |

## 12e. Slop

**Slop** makes a crossword from a few typed words. The person who asks opens a **waiting room**: a page with its own link, where friends gather and watch the puzzle being made. When the puzzle has passed every check it becomes an ordinary game with everyone who is waiting already seated, and their screens go to it. From there on nothing about the room is new. `packages/protocol/src/slop` holds the type of every body below and the rules the vectors pin (`vectors/slop/`); `design/slop/ARCHITECTURE.md` holds the service that makes the puzzles, the tables and the reasons.

A waiting room is not a game. There is never a game without a puzzle, so everything sections 2 to 10 say of a game stays true, and the session service never hears of a wait.

**What may be known before the game (INV-6).** The person who asked is about to solve the puzzle too, so they are told no more of it than anyone. `SlopWait` is all that any screen is sent during the wait. It has no field for a letter or a clue, and neither has any other answer on these routes.

| Stage | `state` | Everyone in the waiting room reads | What stays on the server |
| --- | --- | --- | --- |
| in the line, then finding words | `queued`, `words` | who is here, who is asking, how many asks are ahead. The person who asked also reads their own words | the words, until they have been read and passed; every word found |
| the title is up | `words`, `grid` | the words unless they are kept, the title, the idea, and what the words were turned into | the theme answers. Neither line gives one away |
| placing squares | `grid` | the last eight patterns tried, as black squares | the letters in each |
| the pattern is settled | `clues` | the pattern, and how many clues it has. Anyone may pick a square to start on | the answers |
| checking | `checks` | the same | every draft of a clue: a draft can hold its own answer, which is one thing the checks look for |
| ready | `ready` | `gameId` | the clues come with `ClientPuzzle`, like any puzzle's |

`vectors/slop/wait.json` pins every row for both readers, and what a screen draws for it.

### Routes

Every route takes a bearer token, but the one public read. "Asks" needs a full account (`FULL_ACCOUNT_REQUIRED`) with the `slop` feature (section 12). Everything else in a waiting room is for guests too and is behind no feature, so a friend needs nothing but the link. A screen seat reads none of it (section 12b). A waiting room that does not exist and one the caller is not in are answered alike, `404 SLOP_NOT_FOUND`, and so are an ask that does not exist and someone else's.

| Route | Who | Behavior |
| --- | --- | --- |
| `POST /slop/rooms` | asks | `{words, size, level, wordsPrivate?, crewId?}` opens a waiting room with the ask in it; `201`, `SlopWait`. `crewId` asks the crew (section 12d, "A puzzle being made") |
| `POST /slop/rooms/{id}/asks` | who opened it | the same body, for another try in the same room; `200`, `SlopWait`. When the room has a game already, nothing is asked and the answer says where the game is |
| `GET /slop/asking` | asks | whether this person can ask now: `{can, why, nextAt, left}`; "How many puzzles" below |
| `GET /slop/rooms/{id}` | in it | `SlopWait` as it is now for this reader |
| `PATCH /slop/rooms/{id}/me` | in it | `{start}`, the square to start on, or null; `204`. A square that is not on the pattern showing is not kept |
| `DELETE /slop/rooms/{id}/ask` | who opened it | stop the ask that is running; `200`, `SlopWait`. When the puzzle was first, the answer has its `gameId` |
| `GET /slop/link/{token}` | public | `{state, host, people, title, words, wordsPrivate}`, or `404 SLOP_LINK_NOT_FOUND` |
| `POST /slop/link/{token}/join` | any authenticated user, guests included | `200 {waitingRoomId}` or `200 {gameId}`; "The link" below |
| `GET /slop?before=` | asks | the gallery: `{ask, running, pictures, nextBefore}` |
| `PATCH /slop/asks/{id}` | who asked | `{wordsPrivate?, onWall?, inHouse?}`; `204` |

```json
{
  "waitingRoomId": "...",
  "link": "https://crossy.party/slop/{token}",
  "host": "<userId>",
  "people": [ { "userId": "...", "name": "Mara", "avatarUrl": null, "here": true, "start": 14 } ],
  "ask": {
    "askId": "...", "size": 9, "level": "medium", "askedAt": "2026-12-22T20:00:00.000Z", "usuallySeconds": null,
    "state": "grid", "why": null, "ahead": 0,
    "words": "a pigeon's five year plan", "wordsPrivate": false, "namesSomeone": false,
    "title": "Coo d'État", "idea": "...", "turned": null,
    "tries": [ { "n": 6, "mask": ["....#....", "..."] } ], "mask": null, "entries": null
  },
  "gameId": null,
  "crew": null
}
```

- `size` is 9 or 15, squares a side. `level` is `easy`, `medium` or `hard`.
- `host` is the person who asked. `people` are in the order they came, which is the order they are seated in. `here` is who has asked for the waiting room in the last ten seconds.
- `ask` is the latest. A waiting room holds one at a time. When one ends with no puzzle the next takes its place, and the link and the people stay. A square picked on the last one's pattern does not carry over.
- `usuallySeconds` is the middle time of recent puzzles of that size, null until enough have been made to say. An app MUST NOT show a time of its own invention.
- `mask` is section 12's silhouette. A client drops one that has any other character in it.
- `crew` is the waiting room's crew, `{crewId, name, people}` as in section 12d, for a reader in it. It is null for a waiting room of no crew, and for anyone else, who is not told there is one. A chair of the crew's with nobody at it says only that its person is not here yet: never that they were not asked, muted the crew or said Not now.

**When to ask.** `GET /slop/rooms/{id}` has an `ETag`, `Cache-Control: private, no-cache`, and is `304` to a matching `If-None-Match`. An app asks every 2 seconds while its person is looking at it, and never from the background. Every other answer is `no-store`. There is no alert when a puzzle is ready, so no words may promise one: a person who leaves finds the game among their rooms.

**One at a time.** A person has one ask running. A second is `409 SLOP_RUNNING` with the `waitingRoomId` where the first can be watched. The same words, size, level and crew again within a minute answer with that waiting room, `200`.

**How many puzzles.** As many as the person's plan has (section 12f): a number, in a window that opens with the first puzzle and closes with the whole count back at once. A puzzle that was made or is being made counts, and so does one that the person stopped after the model had been asked anything. One that failed or was refused does not. It counts from `askedAt`, and goes on counting when its waiting room has been deleted. **Ten asks of any kind in any 24 hours**, counted back from now, is the most all the same. Deleting an account takes its plan with it and gives nobody one of those ten back. The feature `slopunlimited` lets an account off both counts, and off nothing else.

Past either, an ask is `429 SLOP_DAY_FULL` with `nextAt`, the first time this person can ask again, and the same in seconds as `Retry-After`. That is when the plan's count resets, or later if it is the ten asks that they wait for.

What Slop spends on the model has a limit for everybody together, in any 24 hours and in a calendar month (UTC), and no account is let off. An ask that is running holds the most it could still use. When there is no room for one more puzzle an ask is `SLOP_BUSY` if the asks that are running hold that room, since they give back what they do not use, and `SLOP_CLOSED` if the money is spent. A puzzle being made is finished. No answer gives a figure or says that money is the reason. When the server cannot tell what was spent it is `SLOP_CLOSED`.

`GET /slop/asking` says the same before anyone has typed, and asks for nothing: `{can, why, nextAt, left}`.

- `why` is `running`, `closed`, `dayFull` or `busy`, in that order when more than one is true, and null when they can. A `why` an app does not know is still a no.
- `left` is how many more this person can ask for now by the two counts, and null for an account that is not counted. An app says so when it is one, and not before.
- `nextAt` is the first time they can ask for another when `left` is 0, and null otherwise: the plan's reset, or later as above. `GET /me/usage` has the reset with some still left. It comes with `running` too: an app that offers other words for a puzzle being made says so before it stops that one, which the person would lose for nothing.

It is a hint. The ask itself decides, one at a time for everybody, so two at one moment cannot both take the last place.

**The turn into a game.** The puzzle goes into the asker's library, a game is made, the asker is its host, and everyone in `people` is seated: full accounts as `solver`, guests as `spectator`, as section 12's join seats them. All of that and the waiting room's `gameId` are written together, or none of it is. A stop that comes first wins; one that comes later finds the game. The game's timer starts with its first letter, as always. The puzzle's author reads "Slop, for Mara", so an app that prints "By" before an author is right with no change. A crew's waiting room makes the crew's game, with the crew's colours, and its invitations become the game's in the same transaction (section 12d).

### Words

`words` is one line of 3 to 140 characters (`SLOP_WORDS`, `422`, with `no`: `short`, `long` or `characters`), in the form `vectors/slop/words.json` pins.

**Read before they are shown.** Until Slop has read the words and passed them, only the person who typed them reads them. A friend reads that somebody is asking. Then the friends read them too, unless they are **kept**:

- the person who asked kept them, at the ask or at any time since; or
- they name someone, and the person who asked has not chosen. That is a person who is not in public life, or any real person when Slop turned the words. `namesSomeone` says so to that person alone, so an app can offer the choice.

Of kept words a friend reads `wordsPrivate: true` and nothing about why. If Slop turned kept words into something else, only the person who asked is told: `turned` would say what the words were like. `wordsPrivate` can be changed at any time, on or off, and every answer follows it. In a request to ask, only true is a choice.

**Lines about the puzzle.** The title, the idea and `turned` are written by a model, so each is held to `passes` in `words.json` before it is stored where the API can read it: it gives no answer away, and when the words name someone it does not say the name. The words themselves may be one answer in the grid. The person typed that, and a puzzle about a cat called Biscuit wants BISCUIT.

### When there is no puzzle

| `state` | `why` | What happened | Who reads it |
| --- | --- | --- | --- |
| `stopped` | | the person who asked stopped it | everyone |
| `failed` | `noCrossword` | the words gave nothing a crossword can be made of | everyone |
| `failed` | `unfinished` | it could not be finished | everyone |
| `refused` | | Slop will not make that | the person who asked. Everyone else reads `failed`, `unfinished` |

The title and the pattern go, because they were of a puzzle that will never be. The words stay for whoever was reading them, so the next try can start from them. A client that reads a `state` it does not know treats it as `words`.

### The link

`https://crossy.party/slop/{token}`, whole, as `link`. `token` is 128 random bits as 22 characters of base64url (`^[A-Za-z0-9_-]{22}$`). It works for as long as the waiting room is kept.

| When | `state` | The page says | `join` |
| --- | --- | --- | --- |
| a puzzle is being made, or the last try ended under an hour ago | `waiting` | who is waiting, the title, the words unless kept or not yet read | into the waiting room |
| the game is on | `on` | who has a seat, the title, the words unless kept | a seat in the game |
| the puzzle was solved | `solved` | who solved it, the title, the words unless kept | a person who had a seat goes back to the room. For anyone else `409 SLOP_OVER`, `how: "solved"`, with the `puzzleId` that `POST /games` takes to start a room of their own |
| the game was closed unsolved | `closed` | the title | `409 SLOP_OVER`, `how: "closed"`, but for a person who had a seat |
| no puzzle, and an hour has gone by, or the account that asked is gone | `neverMade` | nothing about anyone | `409 SLOP_OVER`, `how: "neverMade"`, but for a person already waiting while the account is there |

**No seat is ever made in a room that is over (INV-6):** a finished board is the answer. Having waited is not having had a seat. Someone the room's host removed is `403 DENIED`.

The page calls people by their whole names (section 12d, "Names"), gives no id and no picture, and is what a stranger may read. A chat's preview of the link is fixed words and a fixed picture: no name, no words, no title.

### How hard

A level is a promise about the whole board, kept by measuring every clue before the puzzle is finished. A small model tries each clue knowing only its length, then with half its letters. A clue it never gets is **hard**. What is counted is how many come at once, how many are hard, and how many hard ones hang together through squares they share, since those hold one another's letters back.

- **Easy** is a Monday: at least seven in ten at once.
- **Medium** is a Wednesday's mix: about half at once, and the hard ones apart or nearly.
- **Hard** is at least as tough as the first board in `vectors/slop/level.json`, where four hard clues of thirty are all joined.

At every level each part of the board has a way in, and two names that a good many solvers would not know never cross. The numbers are in one file, `packages/protocol/src/slop/levels.ts`, and are expected to change with play. A puzzle that is not of the level asked for is not shipped as that level.

### The gallery

`GET /slop` answers with the wall of one person: twenty pictures, newest first, and `nextBefore`, which is the next page's `before`. A picture is on it for the first of these that fits, as `from`:

| `from` | Which |
| --- | --- |
| `you` | the person asked for it. The only one that still shows when it is off the wall |
| `room` | they have a seat in a room that played it |
| `crew` | someone in a crew with them asked for it (section 12d) |
| `house` | it was hung for everyone |

Having once shared a room is not enough: a room's code can be passed on, and one evening would open everything a person ever asks for.

| | Who reads it |
| --- | --- |
| title, pattern, size, level, who asked, how many rooms have played it | everyone whose wall it is on |
| the words | the same, unless they are kept: then the person who asked |
| who was first right in each square, as `painting` | a person who had a seat when their room solved it |
| any letter or clue | nobody |

- `painting` is `{people: [{userId, name, slot}], squares}`: for each square an index into `people`, or null. It is the first-correct map of `GET /games/{id}/analysis` and no letter. Without one an app draws the pattern.
- `ask` is the answer of `GET /slop/asking`. `running` is their waiting room while an ask runs.
- Playing one is `POST /games` with its `puzzleId`, or going back to `room.gameId`.
- `PATCH /slop/asks/{id}` with `onWall: false` takes a picture off everyone else's wall. Rooms playing it go on. `inHouse` hangs it for everyone, and is `FORBIDDEN` to every account but the one the API is told of.

### What changes elsewhere

- **`GET /games/{id}`** gains `slop`, `{askId, level, askedBy, words, wordsPrivate}`, or null for a puzzle Slop did not make. The words follow the rules above for this reader.
- **`GET /me`** can name `slop`, which opens the gallery and asking, and `slopmaking`, which has to be on as well for anything new to be made, and `slopunlimited`, which lets an account off the count of its own puzzles. No client needs the last two: `GET /slop/asking` says what can be done.

- **`GET /games/{id}/ending`** can have a show for a puzzle Slop made (section 12, "A show"). Whether one is staged is settled when the puzzle is asked for, by the flag `stage-slop-endings` for the person who asks (ANALYTICS.md, "Feature flags"), so everybody in a room gets the same. It is thought of from the puzzle's own words once the puzzle is a game. What was typed is used only where everybody may read it: not when it is kept, names somebody or was turned. The line its letters spell, if they spell one, passes what a title passes. No route of this section says a word of any of it (INV-6): the flag is no feature, and `GET /me` never names it.

All additive (section 14). A Slop game is an ordinary game to an app that knows nothing of Slop.

**Not here yet.** Asking from the Studio, opening a finished puzzle in the Studio, reporting a clue, and saying how hard a puzzle felt each add routes to this section when they are built. Several people adding to one ask is not decided.

### Limits and errors

| what | keyed by | limit |
| --- | --- | --- |
| asks running | user | 1 |
| puzzles | user | as many as the plan has (section 12f) |
| asks of any kind | user | 10 in any 24 hours |
| `POST /slop/rooms`, `POST /slop/rooms/{id}/asks` | user | 10 per 10 minutes, together |
| `GET /slop/link/{token}` | client IP | 60 per minute |
| `POST /slop/link/{token}/join` | user | 30 per minute |

The puzzles and the asks are counted from what is stored, and answer `429 SLOP_DAY_FULL`. The last three are per instance and answer `429 RATE_LIMITED` with `Retry-After`, as in section 12b, whose rule for a client IP applies. Section 12's error body, `{error, message}`, with these codes added. No message, and no log line, holds the words, a title or anything of a puzzle.

| Code | HTTP | Meaning |
| --- | --- | --- |
| `SLOP_NOT_FOUND` | 404 | no such waiting room that the caller is in, or no such ask of theirs |
| `SLOP_LINK_NOT_FOUND` | 404 | no waiting room has this link |
| `SLOP_RUNNING` | 409 | the caller has an ask running; carries `waitingRoomId` |
| `SLOP_OVER` | 409 | there is nothing to join; carries `how`, and `puzzleId` with `solved` |
| `SLOP_WORDS` | 422 | the words cannot be taken; carries `no` |
| `SLOP_DAY_FULL` | 429 | the caller has had their puzzles for now; carries `nextAt`, and `Retry-After` |
| `SLOP_BUSY` | 503 | too many asks are waiting or being made. Trying again in a few minutes is worth it |
| `SLOP_CLOSED` | 503 | nothing new is being made for now. The gallery stays open |

## 12f. Plans

Every account is on a **plan**: **Regular** or **Deluxe**. On the wire they are `free` and `deluxe`. A plan is a name and a set of limits. It says nothing about who a person is, and nobody is sent anyone's plan but their own. A guest has none.

A **limit** is a thing, a number and a window: so many of the thing in so many hours. The window opens with the first use. Everything used in it counts until it closes, and then the whole count is back at once. The next window opens with the next use. One thing is limited, `slopPuzzles` (section 12e says what counts as one):

| Plan | `slopPuzzles` | The count resets |
| --- | --- | --- |
| Regular | 2 | 30 days after the first |
| Deluxe | 5 | 24 hours after the first |

`packages/protocol/src/plans/limits.ts` holds the numbers. A day is 24 hours, so no time zone comes into it.

**Which plan.** An account is on Regular until the flag `deluxe` is on for it, and on Deluxe for as long as it is (ANALYTICS.md, "Feature flags"). The flag is not a feature and is not in `features`. The API keeps the plan, and the one kept holds whenever the flag cannot be read: nobody's plan changes because somebody did not answer. **A change of plan starts a new count**, from that moment and with nothing used.

| Route | Who | Behavior |
| --- | --- | --- |
| `GET /me/usage` | full account | the caller's plan and what is left of each limit, below; `no-store` |
| `DELETE /me/usage/card` | full account | the card that says the plan is now Deluxe has been closed; `204`, however often |

A guest is answered `403 FULL_ACCOUNT_REQUIRED` by both.

```json
{
  "plan": "deluxe",
  "limits": [
    {
      "name": "slopPuzzles", "count": 5, "hours": 24,
      "left": 3, "resetsAt": "2026-12-25T18:10:00.000Z", "lastUsedAt": "2026-12-24T19:02:00.000Z",
      "puzzles": [ { "gameId": "...", "title": "Coo d'État", "mask": ["....#....", "..."] } ]
    }
  ],
  "card": false
}
```

- `limits` holds the limits on what this account can reach, and no others. An account without the feature `slop` has none, and nor does one that `slopunlimited` lets off the count. With `limits` empty an app shows no plan and no card.
- `resetsAt` is null until the first use, and again once the window has closed.
- `lastUsedAt` is the last use in the open window.
- `puzzles` is what the open window's uses made, oldest first, each with the game to open. One that is being made, or was stopped, is used and has no row. It is null for a thing that makes no puzzles. A row has no letter, no clue and none of the words: its owner may not have solved it yet (INV-6).
- `card` is true from when an account is put on Deluxe until the card has been closed on one of its devices. An app shows it once, and closes it for good when the person closes it or opens the page that shows the plan.
- A limit whose `name` an app does not know is left out, and a `plan` it does not know is no answer.

## 12g. Colours

A room gives each person a colour, one of the twelve slots of the identity roster (section 4), and keeps it. A person can choose another while the puzzle is being solved. A slot on these routes is a whole number from 0 to 11. `vectors/identity/kept-colors.json` pins the three rules, `roomColors`, `slotOnJoining` and `freeSlots`, and `packages/protocol` holds them.

**What a room keeps.** A slot is settled when a person takes their seat and stays theirs until they choose another. Who comes in, goes, is removed or deletes their account repaints nobody else. It is the first of these that somebody can have:

1. their colour in the room's crew (section 12d), unless somebody in the room wears it;
2. the last colour they chose, in any room, if it is free here;
3. the one section 4's rule gives.

A room from before slots were kept has none. It is coloured by section 4's rule over the people in it, as it always was. Before anybody next takes a seat, goes or chooses there, everyone's slot is written down as it is.

**Which are free.** A colour is free to a person when nobody else in the room wears it and nobody else in the room's crew has it. Someone in the crew who is not in the room, or has only been asked into the crew, holds theirs. So a colour can be worn by nobody here and not be free. Past twelve people in a room two of them share one, and none is free until one has nobody. A full crew leaves none free in its rooms.

| Route | Who | Behavior |
| --- | --- | --- |
| `GET /games/{id}/colour` | member | `200 {slot, free}`: the caller's own, and the ones they may change to, ascending, without their own. `free` is what is free whether or not the room is over |
| `PUT /games/{id}/colour` | member | `{slot}`; `200 {slot, free}` as they are now. Their own colour again is no error, so a request can be sent again |

Any member has both, guests and people watching included. A person changes their own colour and nobody else's.

`PUT` refuses, and then nothing is written:

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION` | 400 | `slot` is not one of the twelve |
| `NOT_PARTICIPANT` | 403 | the caller has no seat in the room, or there is no such room |
| `GAME_ENDED` | 409 | the puzzle is solved or was closed, and keeps the colours it ended with; carries `how`, `solved` or `closed` |
| `COLOUR_TAKEN` | 409 | somebody has it; carries `slot` and `free` as they are now, so an app can draw them without asking again |
| `RATE_LIMITED` | 429 | more than 30 a minute from one person, with `Retry-After` |

```json
{ "error": "COLOUR_TAKEN", "message": "somebody has this colour", "slot": 3, "free": [0, 5, 9] }
```

Of two people who ask for one colour at the same moment, one gets it and the other is answered `COLOUR_TAKEN`. The answer does not say who has a colour, nor that a crew holds it: a member who is not in the room's crew is not told that there is one (section 12d). An app whose `GET /games/{id}` names a `crew` can say so itself.

**In a crew's game** the person's chair in the crew changes with it, in the same transaction, a chair held by a question they have not answered included. The crew's other rooms keep the colours they gave. A person who is not in the crew changes only their colour in the room.

**The last one chosen** is kept with the account, a guest's too, as `colour` on `GET /me`: a slot, or null for someone who never chose. It changes only here. It goes when the account is deleted. An app takes a `GET /me` with no `colour` for a server that has none of this, and offers no change.

**The room hears at once.** Every connection, the person's own and the screen seats' included, is sent `playerConnected` with the new `color` (section 6). When the person has no connection open, `playerDisconnected` follows, so that they stay away. An app from before this section repaints the person from the first, wherever it draws them, and needs nothing new. Best-effort, like a kick: the next `welcome` or `sync` has the colour in any case.

Filled squares wear a writer's colour in what an app draws once the puzzle is solved, so a change before then is what those squares are painted with.

INV-6: slots and nothing else.

## 12h. Asking one person about a clue

Somebody stuck on a clue can ask one person about it. That person finds the clue marked, in the room and on home, and their phone may say so. An **ask** is who asked, who is asked, one clue and a time. `packages/protocol/src/asks` holds the type of every body below and the rules `vectors/asks/` pins; `design/solve/ASKING.md` says what each app shows.

A clue is named by its number and its direction, `{ "number": 36, "direction": "down" }`, `direction` exactly `across` or `down` (ASCII, INV-1), as everywhere on REST.

Every route takes a bearer token, a guest's included. A screen seat reads none of it (section 12b). Answers are sent with `Cache-Control: no-store`, but the two reads.

| Route | Who | Behavior |
| --- | --- | --- |
| `POST /games/{id}/asks` | host, solver | `{userId, clue, filled?}`; `204`, with no body. `filled` is whether the clue is filled in on the asker's own board; "How long" below |
| `GET /games/{id}/asks` | member | `200 {muted, asks}`: the caller's own, in this room |
| `PATCH /games/{id}/asks` | member, or somebody asked in this room | `{notifications: "on" \| "muted"}`; `204`, also when it says so already and when the puzzle is over |
| `POST /games/{id}/asks/visited` | member | `{clue, askedAt}`; `204`, also when nothing waits. "How long" below |
| `POST /games/{id}/asks/dismissed` | authenticated | `{clue, askedAt}`; `204`, also when nothing waits. "Dismissing" below |
| `POST /games/{id}/asks/join` | anyone | `200 {gameId, role}`; "Coming in" below |
| `GET /asks` | authenticated | `200 {rooms}`: every ask that waits for the caller, in rooms they are in and rooms they are not |

**Who can ask whom.** A host or a solver, while the puzzle is being solved. They can ask anyone else with a seat in the room, a spectator and a guest included, in a crew with them or not. They can ask someone with no seat only when the two share a crew, both having come into it: for that person the ask is also the way in. Nobody asks themselves.

**What is refused.** The first that fits (`vectors/asks/who.json`):

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION` | 400 | the body names no person or no clue |
| `GAME_NOT_FOUND` | 404 | unknown `gameId` |
| `NOT_PARTICIPANT` | 403 | the caller has no seat in the room |
| `FORBIDDEN` | 403 | the caller is a spectator, or named themselves |
| `GAME_ENDED` | 409 | the puzzle is over; carries `how`, `solved` or `closed` |
| `CANNOT_ASK` | 422 | that person has no seat in the room and is in no crew with the caller, or is nobody |
| `CLUE_NOT_FOUND` | 404 | the puzzle has no such clue |
| `RATE_LIMITED` | 429 | the same person asked twice in a minute, or more than ten asks in a minute; carries `Retry-After` in seconds |

**Nothing comes back about the person asked.** The answer is `204` and nothing else, the same bytes whether they muted the room, have no phone, have the room open, or have read it. No answer, error, count or limit says any of that, and it is written before anybody is told, so nor does the time it takes. Someone the host removed from the room can be named by a person in a crew with them; that too is `204`, and nothing is written, since the removal is for them and for whoever did it.

**One ask, renewed.** The same person asking the same person about the same clue again renews the ask: its time moves, and there is still one. Two people asking about one clue are two asks. There is no most, only the two limits above, which count what the asker sent and nothing else. Both are per instance, as in section 12b.

**How long.** An ask **stands** while the puzzle is being solved, the asker has a seat in the room, the host has not removed the person asked, and that person has a seat or still shares a crew with the asker. That is worked out each time it is read (`vectors/asks/standing.json`) and never stored. When a puzzle ends, or either person is removed from the room or deletes their account, the ask is deleted, then or within the hour, so nothing is kept of who asked whom once a puzzle is over.

Any clue can be asked about, filled in or not, and an ask keeps which it was, as `wasFilled`. The asker's app says, by its live board, as `filled`; for an app that says nothing the server reads the board it has. An ask is **listed** while it stands and

- its clue was not filled in, and is not now; a cleared square brings it back; or
- its clue was filled in, whatever becomes of the squares, until the person asked has been on the clue. Their app says so with `POST /games/{id}/asks/visited` when the cursor leaves the clue or its person leaves the room, naming the clue and the `askedAt` of the latest ask about it that it had. That deletes what they were asked about the clue while it was filled in, up to that time, and nothing else, so one that arrives as they leave still waits. An app from before this never says so, and for it such an ask ends as any other does, with the puzzle.

**Dismissing.** Either kind also ends when the person asked says so. `POST /games/{id}/asks/dismissed` names a clue and the `askedAt` of the latest ask about it that their app had, and deletes what the caller was asked about the clue up to that time, by everybody, filled in or not (`vectors/asks/standing.json`, `dismissed`). One that arrived since still waits, a cleared square brings back nothing that was dismissed, and asking again is a new ask. The server keeps no record that anything was dismissed. The rows are the caller's own, so somebody asked from outside the room sends it too, and with nothing to dismiss the answer is the same `204`, an unknown room and an `id` that is none included, so it says nothing of a room to anybody. A room's whole card is one request for each clue. Their other devices follow at their next read, as with a visit. An app gives a while to undo it before it sends this (`design/solve/ASKING.md`, A26), and an app from before this never does.

Whoever asked is told nothing of a visit or of a dismissal, and is answered the same before and after one.

**Filled in** is every square of the clue holding a value, a pencilled one and a rebus included (`vectors/asks/filled.json`). It is not "right", and nothing here says whether a letter is (INV-6). The API reads the board as the session last wrote it, up to five seconds ago; an app in the room holds the live one and MUST decide by that.

```json
{
  "rooms": [
    {
      "gameId": "...", "name": null, "title": "Tuesday Mini", "rows": 3, "cols": 3, "mask": ["..#", "...", "#.."],
      "inRoom": false,
      "muted": false,
      "asks": [
        {
          "clue": { "number": 36, "direction": "down", "text": "Sharp turn" },
          "by": { "userId": "...", "name": "Greg Olsen", "avatarUrl": null, "slot": 4 },
          "askedAt": "2026-12-27T20:00:00.000Z",
          "wasFilled": false
        }
      ]
    }
  ]
}
```

- `GET /games/{id}/asks` answers the `muted` and `asks` of one room; `asks` is empty when nothing waits. A caller with no seat is `NOT_PARTICIPANT`, asked or not, and reads `GET /asks`.
- `asks` is newest first, and so are `rooms`, by their newest. A room with nothing waiting is not in `rooms`.
- `clue.text` is the clue's plain text (section 12, "Clue markup"). `name` is the room's own and `title` the puzzle's. `by.name` is null for somebody with no name, read "Someone". `by.slot` is the colour the room keeps for them (section 12g), null in a room from before rooms kept one, which an app colours as it colours that person anywhere else.
- `wasFilled` is true for a clue that was filled in when it was asked about, and `false` when absent.
- `muted` is the caller's switch for that room and says nothing of a crew they muted.
- Both reads have an `ETag`, `Cache-Control: private, no-cache`, and are `304` to a matching `If-None-Match`.

**When to read.** An app reads the room's right after every `welcome`, and holds the list from then on by the `asked` notice and by its own board. It reads `GET /asks` when home comes to the front, and every 30 seconds while a person looks at home. The website reads it on every page, whenever section 12d says to ask for invitations ("When to ask"), its hidden tab included, unless every room and every crew that could bring an ask is muted. A phone reads nothing from the background. Only the person asked is ever sent an ask.

**Coming in.** `POST /games/{id}/asks/join` is what pressing a notification or home's card does, for a person who is in the room and for one who is not. The first that fits (`vectors/asks/standing.json`): they have a seat, `200`, whatever else is true; the host removed them, `403 DENIED`; no ask to them stands in the room, `409 ASK_ENDED`; otherwise they come in as a solver, as section 12's join seats a full account, `200`. A clue filled in meanwhile is not in the way. `ASK_ENDED` is one answer for a puzzle that is over, an asker who has gone, a crew no longer shared, an ask they dismissed and a room nobody asked them into, an unknown one included, so it says nothing of a room to somebody outside. The session makes completion durable before anyone is told of it (INV-3), so nobody comes in by an ask to a finished board (INV-6). Coming in is coming into the room by any door: in a crew's room it answers the crew's invitation too (section 12d). The limit is section 12's for joining, with a budget of its own: 30 a minute.

**Someone with the room open** is always told there, by the `asked` notice (section 6), on every connection they have. Their phones are left out only when one of those connections has done something in the last 2 minutes: it connected, or it sent any frame but a `heartbeat`. Otherwise they are told in the room and on their phones, since a laptop left open on a room is not somebody at it. The API asks the session once, after the asker has been answered, and the session does both. A room that is asleep is not woken for it. An app puts the ask with the ones it has, in place of an earlier one by the same person about the same clue, and ignores one whose clue its puzzle does not have.

### On a phone

An iPhone or an Android phone registered as section 12d says ("Devices") is sent an ask unless its person has muted it or is using the room ("Someone with the room open" above). A guest has no phone registered, so for them the mark is all there is.

**What it says.** "Greg Olsen asked you about 36 Down", and under it the clue's words, cut at a word with an ellipsis past 120 characters (`vectors/asks/notification.json`, `line`). The words are the copy catalog's, in English. A clue with no words has no second line. It holds no letter, no pattern of a word and no invite code (INV-6).

**One for each room.** A phone shows the last ask from a room, and a new one takes its place: `apns-collapse-id` and `thread-id` are the room's id, and an Android app does the same by `gameId`. The first ask from a room sounds. For five minutes after it the next ones, whoever asks and whatever the clue, replace it without a sound and without lighting the screen (`vectors/asks/phone.json`). It is not worth delivering four hours after it was asked. It never sets a number on the app's icon.

What Apple is sent, and the same with `sound` absent and `interruption-level` `passive` for one that makes no sound:

```json
{
  "aps": {
    "alert": { "title": "Greg Olsen asked you about 36 Down", "body": "Sharp turn" },
    "sound": "default",
    "interruption-level": "active",
    "category": "CLUE_ASK",
    "thread-id": "<gameId>"
  },
  "ask": { "gameId": "<gameId>", "clue": { "number": 36, "direction": "down" } }
}
```

What Google is sent, as `data` with no `notification`, at high priority; `sound` is `on` or `off`:

```json
{
  "about": "ask",
  "gameId": "<gameId>",
  "number": "36",
  "direction": "down",
  "at": "2026-12-27T20:00:00.000Z",
  "sound": "on",
  "title": "Greg Olsen asked you about 36 Down",
  "body": "Sharp turn"
}
```

An Android app shows one of these for each `gameId`, and drops one whose `at` is earlier than the one it shows, since Firebase does not keep messages in order.

A browser is sent it in the shape of section 12d ("In a browser"), with the room's id as `tag` and `Topic`, `silent` true and `Urgency: normal` for one that makes no sound, and this `data`. A browser is quiet when one notification takes another's place unless it is told otherwise, so the website shows one that is not `silent` with `renotify`.

```json
{ "about": "ask", "gameId": "<gameId>", "clue": { "number": 36, "direction": "down" }, "at": "2026-12-27T20:00:00.000Z" }
```

**Pressing it** is "Coming in", and then the room, on the clue. Its one button mutes the room and does not open the app: `PATCH /games/{id}/asks`. An app in front of its person shows no banner for an ask in the room that is open. An app takes a room's notification away when its person opens the room, or when `GET /asks` no longer has it.

**Mute.** A person mutes one room, from the notification, from home's card or from the room, and can undo it (`PATCH /games/{id}/asks`). Muting a crew (section 12d) covers asks in that crew's rooms, and asks from outside a room the person is not in when they have muted every crew they share with the asker. A crew that went quiet by itself mutes nothing here, since its person did not choose that. A muted ask is written, listed and told in the room like any other: only the phone is silent. A room's switch goes with the room's asks when the puzzle ends.

A notification can fail to arrive and nothing says so to anyone.

## 13. Conformance vectors

Location: `vectors/` at the repo root. JSON files, one per behavior cluster, each an array of cases. Two runners consume the same files in CI: vitest for the TypeScript engine, XCTest for the Swift port. A divergence between runners, or between a runner and this document, is a build failure. Vectors are normative over this prose.

**Reducer vectors**, case shape:

```json
{
  "name": "overwrite flips value and attribution",
  "given": {
    "cols": 5,
    "rows": 4,
    "blocks": [2, 6, 13],
    "status": "ongoing",
    "seq": 7,
    "cells": { "0": { "v": "A", "by": "u1" } }
  },
  "when": [
    {
      "type": "placeLetter",
      "commandId": "c9",
      "cell": 0,
      "value": "B",
      "by": "u2",
      "at": "2026-07-07T00:00:01Z"
    }
  ],
  "then": {
    "events": [
      {
        "type": "cellSet",
        "seq": 8,
        "cell": 0,
        "value": "B",
        "by": "u2",
        "commandId": "c9"
      }
    ],
    "state": {
      "cells": { "0": { "v": "B", "by": "u2" } },
      "filledCount": 1,
      "seq": 8
    }
  }
}
```

`given.cells` and `then.state.cells` are sparse maps; unlisted playable cells are null. No-op vectors are required: a `placeLetter` with the current value still emits one `cellSet` (new `seq`, `by` updated, `firstFillAt` unchanged), and a `clearCell` on an already-null cell emits one `cellSet` with `value: null`.

The shape above lists only `events` and `state`, so it cannot express a rejection. Rejections use one convention, normative here: a rejected command produces no sequenced event and no state change. Its case sets `then.events` to `[]`, `then.state` to the unchanged state (`seq` included, since a rejection consumes no `seq`; INV-2), and `then.error` to the section 11 code the rejection maps to (`GAME_NOT_ONGOING`, `INVALID_VALUE`, and so on). This distinguishes a rejection from an accepted no-op, which always emits one `cellSet`. `then.error` extends the reducer shape; it is unasserted when absent.

**Comparator vectors**, case shape:

```json
{
  "solution": "XRAY",
  "accept": ["XRAY", "xray", "X", "x"],
  "reject": ["XR", "RAY", "Y", ""]
}
```

Casing is ASCII-only and identical across ports (INV-1). A vector pins it: solution `"ISTANBUL"` accepts `"i"` and `"I"` (first-char, both ASCII) and rejects `"İ"` (U+0130) and `"ı"` (U+0131), so a Turkish-locale client cannot diverge.

**Navigation vectors**, seeded verbatim from v2's proven behavior. The shared fixture is 5 columns by 4 rows with blocks at indices 2, 6, 13:

```
A B . D E
F . H I J
K L M . O
P Q R S T
```

The seed cases for single-cell advance (`getNextCell`); `canEscapeWord` semantics are defined in DESIGN.md section 5, and cases 7/8/11/12 form controlled pairs that isolate the flag (same start cell, flag flipped):

| # | scenario | direction, from, toward | extras | expect |
| --- | --- | --- | --- | --- |
| 1 | next cell across | across, 0, forward | | 1 |
| 2 | previous cell across | across, 1, backward | | 0 |
| 3 | crosses into next row | across, 4, forward | | 5 |
| 4 | clamps at grid bottom | down, 15, forward | | 15 |
| 5 | skips a block across | across, 1, forward | | 3 |
| 6 | skips a block down | down, 1, forward | | 11 |
| 7 | no skipping when escape disabled | across, 0, forward | canEscapeWord=false | 1 |
| 8 | skipping when escape enabled | across, 1, forward | canEscapeWord=true | 3 |
| 9 | empty grid is a no-op | across, 0, forward | empty grid | 0 |
| 10 | invalid start clamps to first cell | across, -1, forward | | 0 |
| 11 | escape disabled holds at word end | across, 1, forward | canEscapeWord=false | 1 |
| 12 | escape is a no-op mid-word | across, 0, forward | canEscapeWord=true | 1 |

Cases 8 vs 11 (both start at 1, forward) isolate the flag: 3 with escape, 1 without. Cases 7 vs 12 (both start at 0, forward) show it is a mid-word no-op: 1 either way.

Planned additions under the same fixture: word-bounds cases, next-word (Tab) and previous-word (Shift+Tab) traversing the circular cross-axis clue cycle (every across clue then every down clue), Tab skipping full clues to land on the next clue's first empty cell, typing wrap at word end (incomplete wraps to start, complete stays), and backspace stepping back through an already-empty cell. Tab's cycle and axis crossing follow the owner decision 2026-07-10, which supersedes v2's same-axis wrap.

**Completion matrix vectors** (reducer cases plus actor integration): repeated completion attempts yield exactly one `gameCompleted`; a filled-but-wrong board emits nothing of its own and stays `ongoing`; **a full-but-wrong board made correct by an in-place overwrite (no change to `filledCount`) completes exactly once**; two players filling the last two cells concurrently yield exactly one completion; any mutation after completion is rejected; a client disconnected across the completion learns of it from the snapshot.

**Check vectors** (`check` family): the completion case shape (it needs `given.solution` for the comparator), with `given` optionally carrying standing `checkedWrong` marks, a `checkCount`, and a `checkVote` (the open vote as `{openedSeq, by, electorate, approvals, rejections}`, or `null`), and `then.state` asserting the same `checkVote` shape. Since D32 the check passes through the attributed majority vote, so a `checkPuzzle` command carries the frozen `electorate` as data (INV-9), a `castCheckVote` carries `voteSeq` and `approve`, and an `expireCheckVote` actor tick drives timeout; engine-emitted events omit `at` and `expiresAt`, which the adapter stamps. Every accepted `checkPuzzle` opens a vote, so the suite's solo-electorate cases (`by` one user, `electorate` that user) assert the auto-pass triple `checkVoteOpened` (`needed` 1), `checkVoteClosed` (`passed`), `puzzleChecked` (now carrying `by`), preserving the pre-vote checks on `wrongCells`, marks, and count verbatim in meaning. The vote lifecycle clusters pin: opening a vote (E=3 and E=2 stay open, strict majority, the solo instant pass, `VOTE_PENDING` on a second proposal); ballots (a decisive approval closes `passed` with `puzzleChecked.by` = the proposer and the proposal's `commandId`, a non-decisive rejection records only, a decisive or unreachable-majority rejection closes `failed` `REJECTED`, and the `ALREADY_VOTED` / `NOT_ELECTOR` / `NO_VOTE_OPEN` gates including a stale `voteSeq`); expiry (`EXPIRED` short of majority, a silent no-op tick with no vote, a ballot after expiry); and cancellation (a clear closes `cancelled` `GRID_BROKEN`, an overwrite keeps the vote open and the later pass computes `wrongCells` on the board at close time, an in-place correction closes `cancelled` `TERMINAL` before `gameCompleted`). The suite also keeps mark clearing on value change only (a same-value no-op keeps the mark, a different letter or a clear removes it, an edit elsewhere touches nothing) and the completion interplay (correcting the last wrong cell completes with zero standing marks). The engine is unimplemented against the vote flow until Wave 15.2, so the family is discovered and shape-validated as hard passes but execution-skipped via the `check` entry in both `vectors.skip.json` manifests.

**Client-store vectors** (run in both vitest and XCTest, like the engine): given sequenced state plus an overlay plus an incoming message (`cellSet`, `error`, `sync`, or a crash-rollback snapshot), assert the resulting overlay and rendered cells, and where a case pins it the store's derived `firstFillAt` (the timer origin the first fill's `cellSet` carries on the delta path, section 6). A non-fatal `error` is in scope because it is what clears the immortal overlay (section 8), the case this family must cover. These pin the duplicated web + iOS reconciliation logic (overlay clear on echo, gap-to-sync re-send, rollback) where drift is most expensive, and cover the immortal-overlay case in section 8. The `reconnecting` cluster pins what is done before the welcome: a correction or a clear goes out after the older write to its square, and a check, a ballot or a reaction not at all.

**Pencil vectors** (D33): one `pencil.json` cluster in each of `reducer`, `check`, `completion`, and `client-store`. They carry `p` on cells and `pencil` on commands, events, overlay entries, and sent frames, and the client-store cluster asserts the rendered pencil set and the conflict-flash triggers (`vectors/README.md`). Each cluster is listed in every port's `vectors.skip.json` `clusters` until that port implements pencil, and drains with it.

**Hand vectors** (D54): one `hand.json` cluster in each of `reducer`, `check`, `completion`, and `client-store`, in the encoding `vectors/README.md` gives ("Hand encoding"). What a hand's text holds and how it is drawn is `vectors/hand`'s.

**Clue-runs vectors** (`clue-runs` family): given a raw vendor-HTML clue string, assert the normalized `{text, runs}` the section 12 laws produce. Each case cites the law it defends. Like `client-store`, this is a _foreign_ family: its consumer is the clue-run parser and renderer in `apps/web` and iOS, not `packages/engine`, so the engine runner shape-validates it but never executes it. The cluster covers each style in the vocabulary, nesting-to-set flattening, adjacent merge, unknown-tag stripping, the `<br>` forms, entity decoding and the parse-before-decode order law, whitespace collapse across a style boundary, trimming an emptied run, the starred-clue literal, the markup-only clue, and the two malformed-tag shapes (section 12 law 12).

**Party vectors** (`vectors/party/`, a top-level family outside `vectors/v1/`): `playback.json` pins `stepPlayback` (section 9a). Given the room's playback, a sequence of `movePlayback` commands each with its sender context, assert each step's result (the next state and the notice, or a drop) and the final playback. Its one reader is the TypeScript the session imports; no device ports the step, so the v1 runners never glob the folder. `follow.json` pins `follow`, the fold every device runs to follow the room's playback: given its config and state, a sequence of inputs (touches, notices, snapshots, cues reached, the toggle, the pill, the screen count, a lapsed echo or hold), assert each step's effects and the final state; its readers are `packages/party` and a Swift and a Kotlin port, each reading the file by path. `seat.json` pins the screen seat (section 12b): the frame gate by connection kind, the seat's handshake order, expiry and play-log entitlement, `board.screens`, its REST reads, and how a pairing code is read. Its gate, handshake and screens cases are the session's, its reads cases the API's, and its code cases every code reader's, the API and each client. `screen-options.json` pins `stepScreenOptions` (section 9b), in `playback.json`'s shape: given the two flags, a sequence of `setScreenOptions` commands each with its context, assert each step's result and the final flags; its one reader is the TypeScript the session imports. `vectors/party/README.md` holds every case shape.

**Reaction vectors** (`vectors/reactions/`, a top-level family outside `vectors/v1/`): `count.json` pins `react`'s `count` (section 9): which counts pass, which drop, and the relayed notice. `record.json` pins the session's shaping of the reaction log: the window, the playback exclusion, coalescing and the caps, as a sequence of reactions and writes with the records each write takes. `replay.json` pins the projection onto the replay's clock that `GET /games/{id}/keystrokes` serves as `reactions` (section 12): `afterEvent`, the clamp into a gap, the seam, the curtain call and the order. `count.json`'s readers are `packages/protocol` (the gate the session runs, and the web's decoder) and each device's decoder; `record.json`'s is the session; `replay.json`'s is `@crossy/endgame`, which only the API imports. `vectors/reactions/README.md` holds every case shape.

**Handshake vectors** (`vectors/handshake/`, a top-level family outside `vectors/v1/`): `utc-offset.json` pins `utcOffsetMinutes` in a `hello` (section 2): the range that is kept, everything that is ignored without refusing the `hello`, and that a screen's is dropped. Its readers are `packages/protocol`, for the session, and the iOS and Android codecs for what they send.

**Flare vectors** (`vectors/flare/`, a top-level family outside `vectors/v1/`): `relay.json` pins what the session does with a `flare` (section 9): the shape, the square, the sender's role, the game's status, the limit of one per user per 5 seconds across their connections, the exact notice and which connections receive it. `receive.json` pins the `flare` notice's shape. `relay.json`'s readers are `packages/protocol` (the codec and `stepFlare`) and the session (the seat gate and a game actor); `receive.json`'s are every decoder, web, iOS and Android. `vectors/flare/README.md` holds every case shape.

**Full board vectors** (`vectors/full-board/`, a top-level family outside `vectors/v1/`): `sent.json` pins which `cellSet` carries `fullButWrong` (section 6), and its reader is the session, through a game actor; `receive.json` pins how the field is read, and its readers are the decoders, `packages/protocol` and the iOS and Android protocol twins. No engine emits the field. `vectors/full-board/README.md` holds both case shapes.

**Crew vectors** (`vectors/crews/`, a top-level family outside `vectors/v1/`): `state.json` pins an invitation's state, whether it holds a chair, what Join does and what a person's list holds (section 12d); `quiet.json` who is asked when a puzzle starts, when a crew goes quiet and what starts it again; `placement.json` where each invitation shows, from the list and the place; `names.json` what a crew nobody named is called; `nearest.json` which crew the people of a finished room are, or nearly are; `offered.json` which crews its puzzle can be added to; `inviting.json` which crews can be invited to a puzzle that is being solved, and `filled.json` how full its board is said to be; `removing.json` who may take a puzzle out of a crew; `table.json` the order of chairs, where each is drawn and who has been in longest; `places.json` where a crew's solved puzzles lie; `painting.json` a solved puzzle as colours and no letter; `standing.json` which of them each animal stands on; `notification.json` an invitation as a phone's notification, an iPhone's and an Android phone's; `devices.json` which phone a body names. `packages/protocol` runs every case but the two that are the phones' own reading. The API imports the first two, `removing.json`, `places.json`, `painting.json` and the parts of `names.json` and `table.json` it needs; the web imports the rest, and iOS and Android port them, each reading the file by path. `vectors/crews/README.md` holds every case shape and rule.

**Ask vectors** (`vectors/asks/`, a top-level family outside `vectors/v1/`): `who.json` pins what becomes of an ask (section 12h); `standing.json` when one stands, when it is listed, what it keeps of its clue, when a visit ends it and what Join does; `filled.json` when a clue is filled in; `phone.json` whether an ask reaches a phone and sounds there; `notification.json` the ask as an iPhone's notification and an Android phone's; `receive.json` the `asked` notice's shape. `packages/protocol` runs every case but the two that are the phones' own reading, which iOS and Android port, with `filled.json` and `receive.json`, each reading the file by path. `vectors/asks/README.md` holds every case shape and rule.

**Web push vectors** (`vectors/web-push/`, a top-level family outside `vectors/v1/`): `notification.json` pins what a browser is sent for an invitation and for an ask (sections 12d and 12h). It has a folder of its own because no phone reads it. Its reader is `packages/protocol`, for the session. `vectors/web-push/README.md` holds the case shape.

**Slop vectors** (`vectors/slop/`, a top-level family outside `vectors/v1/`): `wait.json` pins what each person is sent at each stage of a wait, who is there, what the link does, what its page is sent, and what a screen draws (section 12e); `words.json` what may be typed and which answers a line gives away; `level.json` a measured board against each level. `packages/protocol` runs every case. The API and the service that makes the puzzles import what they need; iOS and Android port `wait.json`'s `screen`, reading the file by path. `vectors/slop/README.md` holds every case shape and rule.

**Either vectors** (`vectors/either/`, a top-level family outside `vectors/v1/`): `check.json` pins which squares of a full board are wrong, none being a board that completes, and `credit.json` who placed a square, where squares are right in more than one way (section 10). Their reader is `packages/engine`. The Swift and Kotlin engines do not port them: no phone is ever sent a solution, so those engines' comparator runs in their own tests and nowhere else. `vectors/either/README.md` holds the case shapes.

**Puzzle file vectors** (`vectors/puzzle-files/`, a top-level family outside `vectors/v1/`): `puz.json` and `ipuz.json` pin what becomes of a puzzle file (section 12): the puzzle a client is sent, what was left out, or the one refusal; `note.json` the plain text of a maker's note. Their reader is `packages/puzzle-files`, and no phone ports them. `vectors/puzzle-files/README.md` holds the case shapes.

**Board vectors** (`vectors/boards/`, a top-level family outside `vectors/v1/`): `holds.json`, `squares.json`, `moments.json`, `drawings.json`, `reading.json` and `limits.json` pin what a client that plays a strip of boards must do (section 12): what each board has, when each square is reached, where everything is at a given millisecond, what a drawing paints, and what is left of something malformed. `steps.json` and `cut.json` are the server's: how long things take where a maker has not said, and what of a strip is sent before the solve. `packages/boards` runs every case, and each app runs the client's as it learns to play one. `vectors/boards/README.md` holds the format and the case shapes.

**Stage vectors** (`vectors/stage/`, a top-level family outside `vectors/v1/`): `reading.json`, `scenes.json` and `sounds.json` pin what a client that plays a show must do (section 12): what is left of one that is malformed, where everything is at a given millisecond and how it is painted, and what is heard. `packages/stage` runs every case, and each app runs them as it learns to play one. `vectors/stage/README.md` holds the format and the case shapes.

**Printing vectors** (`vectors/printing/`, a top-level family outside `vectors/v1/`): `from.json` pins what `puzzleFrom` says of a stored puzzle and who is offered Print (section 12). `packages/protocol` runs every case, and the API and the web import it. `vectors/printing/README.md` holds the case shape.

**Finish sound vectors** (`vectors/finish-sound/`, a top-level family outside `vectors/v1/`): `notes.json` pins the notes that are read from a puzzle's black squares when it is finished, when each is played and how loud. Nothing of it crosses the wire. `packages/finish-sound` runs every case and the web imports it; each phone runs every case against its own. `vectors/finish-sound/README.md` holds the rule and the case shape.

**Plan vectors** (`vectors/plans/`, a top-level family outside `vectors/v1/`): `count.json` pins which window a use falls in, how many are left and when the count resets; `follow.json` which plan an account is on after the flag was read, or was not (section 12f). `packages/protocol` runs every case and the API imports it. No client ports either. `vectors/plans/README.md` holds every case shape and rule.

## 14. Versioning

- `protocolVersion` bumps on any breaking change: removing or retyping a field, changing semantics, adding a required field. Additive optional fields do not bump; clients already ignore unknowns.
- The server supports N and N-1. The deprecation window follows the iOS release cadence; App Store review lag is the reason N-1 exists at all.
- Every bump requires: a changelog entry here, updated vectors, the prior version's vectors frozen under `vectors/frozen/vN-1/` and run in CI against the current server (otherwise "supports N-1" is asserted, not tested), and both clients green in CI before deploy.

**Pre-release amendments.** While v1 is the only version ever deployed and every client deploys continuously from main, v1 may be amended in place, including breaking changes such as a new sequenced event, by owner ruling (2026-07-15). The bump discipline above starts at the first externally frozen release.

Changelog: v1, 2026-07-07, initial. Amended 2026-07-15 (pre-release, owner ruling): room check lands as the sequenced `puzzleChecked` plus the `checkPuzzle` command, `GRID_NOT_FULL`, and the board payload's `checkedWrongCells`/`checkCount`; the never-implemented per-user `checkRequest`/`checkResult` pair is removed (the room check is the only check). Amended 2026-07-18 (pre-release, owner ruling): the room check passes through an attributed majority vote (D32). `checkPuzzle` now proposes a check rather than checking immediately; three sequenced events join the wire (`checkVoteOpened`, `checkVoteCast`, `checkVoteClosed`), `puzzleChecked` gains `by` and fires only as the immediate successor of a passing close, the `castCheckVote` command and the `VOTE_PENDING`/`NO_VOTE_OPEN`/`NOT_ELECTOR`/`ALREADY_VOTED` errors are added, and the board payload gains `checkVote`; wire neutrality is overturned, the check is now fully attributed. Amended 2026-12-15 (additive, no version bump): pencil (D33). `placeLetter` gains optional `pencil`, `cellSet` gains optional `pencil`, the board cell gains optional `p`, a non-boolean `pencil` is `INVALID_VALUE`, the overlay entry carries `pencil`, and the conflict flash also fires on a change of pencil state. An older client ignores both flags and renders pencil as ink. Amended 2026-12-15 (additive, no version bump): room playback (section 9a). The `movePlayback` command, the `playback` notice and the board payload's `playback` join the wire. Every invalid `movePlayback` is a silent drop, so no error code is added; an older client ignores the notice and the field. Amended 2026-12-15 (additive, no version bump): screen seats (section 12b). A `hello` may carry `seat` in place of `token`, a seat's `welcome.self` is `{kind: "screen", seatId}`, and the seat gate, the `screens` notice and the board payload's `screens` join the wire, with the pairing and seat routes on REST. Close `1013` (a seat told to try again later) and `4001` (a seat socket opened elsewhere) join the close codes. No wire error code is added: a seat's refusals reuse `UNAUTHORIZED`, `GAME_NOT_FOUND`, `NOT_PARTICIPANT`, `DENIED` and `ROLE_FORBIDDEN`. Only the web's TV view speaks the seat side; a member client ignores the notice and the field. Amended 2026-12-15 (additive, no version bump): showing a word (section 9a). A `paused` press may carry `word`, and `board.playback` and the `playback` notice carry it while it is up; the step's context gains the puzzle's words. No command, notice or error code is added. An older client ignores the field and sees a pause. Amended 2026-12-16 (REST only, additive, no version bump): picker version 3. Each pick of `GET /games/{id}/picks` gains `tier` (`"full"` or `"beat"`) and `short`, its one-line short form, and new kinds, slots and sentence keys join the lists the client already treats as open. An older client ignores both fields, reads every pick as a full one by its sentences, and keeps a row with its squares lit for a key it does not know. Amended 2026-12-18 (REST only, additive, no version bump): titles. `GET /games/{id}/picks` gains `titles`, the room's reveal of up to five titles in playing order, absent for a room stored before them, each a name and a line, with keys under `endgame.title.` and one new value type, `numeral`. An older client ignores the field. Amended 2026-12-15 (REST only, owner ruling): a game takes a screen however long ago it ended, and a seat expires 12 hours after pairing, whenever its game ends. The bound of 2 hours after the game ended is gone, and with it the REST code `SCREEN_WINDOW_CLOSED`. An older client that maps the code simply never receives it. Amended 2026-12-19 (additive, no version bump): reactions recorded for the replay, and the finish spam (D34). `react` gains optional `count` (1 to 20, absent is 1) and `reaction` carries it when above 1; a non-integer `count` is malformed and one out of range drops the `react` silently, so no error code is added. The session records reactions (section 9), and `GET /games/{id}/keystrokes` gains `reactions` and an `ETag`. An older client ignores both fields, draws one sticker per `reaction` and replays without reactions. Amended 2026-12-19 (additive, no version bump): screen options (section 9b). The `setScreenOptions` command, the `screenOptions` notice and the board payload's `screenOptions` join the wire, and the seat gate drops a seat's `setScreenOptions`. Every invalid `setScreenOptions` is a silent drop, so no error code is added. While the join code is on, `board.screenOptions` and the notice carry the room's invite code, so a screen seat learns it outside the lobby. An older client ignores the notice and the field. Amended 2026-12-20 (additive, no version bump): the flare (section 9). The `flare` command and the `flare` notice join the wire as presence: no `seq`, never in a snapshot, never recorded, at most one per user per 5 seconds, and every invalid `flare` a silent drop, so no error code is added. The seat gate drops a seat's `flare`. An older client ignores the notice (section 3); an older server answers a `flare` with the non-fatal `UNKNOWN_TYPE`. Amended 2026-12-21 (REST only, additive, no version bump): `GET /me` and `PATCH /me` return `features`, the names of the features on for the caller (section 12, "Features"). An older client ignores the field; an older server omits it, which reads as none. Amended 2026-12-21 (REST only, additive, no version bump): section 12c, the Studio's routes for keeping a puzzle being made in its maker's account, and for publishing it to rooms. `GET /puzzles` leaves out an edition that was withdrawn or replaced, and `POST /games` answers `PUZZLE_NOT_FOUND` for one; nothing uploaded is ever either. Amended 2026-12-22 (REST only, additive, no version bump): section 12e, Slop's waiting rooms, link and gallery. `GET /games/{id}` gains `slop`; an older client ignores the field, and an older server omits it, which reads as null. Amended 2026-12-23 (REST only, additive, no version bump): invitations as notifications (section 12d). `POST /devices` and `POST /devices/forget` join the routes. No answer that was there changes, and an app that registers nothing is sent nothing. Amended 2026-12-24 (REST only, additive, no version bump): plans (section 12f). `GET /me/usage` answers with the caller's plan, what is left of each limit and when it resets, and `DELETE /me/usage/card` closes the card that says a plan is now Deluxe. The number of Slop puzzles is now the plan's, in a window that opens with the first, in place of five in any 24 hours; `GET /slop/asking` and `SLOP_DAY_FULL` keep every field, and `nextAt` is the count's reset. The ten asks and the limits on what Slop spends are as they were. Amended 2026-12-26 (REST only, additive, no version bump): `GET /games/{id}/picks` gains `personalities`, one for everyone who placed a square. An older client ignores the field; an older server omits it, and a device then shows nothing. The share card of `GET /s/{token}` says each person's personality in place of the older titles; `titles` of `GET /games/{id}/analysis` is as it was. Amended 2026-12-26 (additive, no version bump): colours (section 12g). `GET` and `PUT /games/{id}/colour` join the routes and `GET /me` gains `colour`. A room keeps the colour it gave each person, so a kick or a deleted account no longer repaints anyone. `playerConnected` is now also sent about somebody who is here already, when their colour changed; the frame is as it was, and an older client replaces the person from it as before. Amended 2026-12-26 (REST only, additive, no version bump): `GET /games/{id}` gains `completedAt` and `abandonedAt`, for a member and for a screen seat (sections 12 and 12b). An older client ignores both; an older server omits both, which reads as not said. Amended 2026-12-27 (REST only, additive, no version bump): once a game is over, `GET /games/{id}` gives a member each person's `displayName` and `color` (section 12). An older client ignores both; an older server omits both, and its clients wait for the `welcome`. Amended 2026-12-27 (additive, no version bump): asking one person about a clue (section 12h). The `asked` notice joins the wire, sent to one person's own connections, and five routes join REST. An older client ignores the notice (section 3), so a person using the room in one is told nothing there until they update. Apple and Google are now sent one clue, the one somebody asked about; until this they were sent none. Amended 2026-12-28 (additive, no version bump): a clue that is filled in can be asked about (section 12h). `asked` and an ask on REST gain `wasFilled`, `POST /games/{id}/asks` takes `filled`, and `POST /games/{id}/asks/visited` joins the routes. `CLUE_FILLED` is no longer answered. An app from before hides an ask about a filled clue by its own board, and never says that its person has been on one, so there the ask waits for the end of the puzzle. Amended 2026-12-28 (clients only, no version bump): the website reads `GET /invitations` and `GET /asks` from a hidden tab, every 2 minutes for its first hour (sections 12d and 12h), and `GET /asks` on every page. No route or answer changes, and a phone still reads nothing from the background. Amended 2026-12-28 (REST only, additive, no version bump): a solved puzzle can be added to a crew by itself and taken out again (section 12d). `DELETE /crews/{id}/games/{gameId}` joins the routes. `POST /crews` and `POST /crews/{id}/people` answer `puzzleIn` beside `crew`, and `canRemovePuzzle` joins `crew` of `GET /games/{id}` and a crew's solved puzzles. Only somebody who solved a puzzle can add it. `number` of a laid puzzle can now go down. An older client ignores the new fields, and goes on adding the puzzle with `people` empty. Amended 2026-12-28 (REST only, additive, no version bump): the person asked can dismiss a clue (section 12h). `POST /games/{id}/asks/dismissed` joins the routes. No answer that was there changes. An app from before never sends it, and for it an ask ends as it did. Amended 2026-12-29 (additive, no version bump): `hello` gains optional `utcOffsetMinutes`, how far the sender's clock is from UTC (section 2). An older client sends none; an older server ignores it. Amended 2026-12-29 (REST only, no version bump): the picture of a solved puzzle is its record half out of a sleeve that is the finished board (section 12). `portrait` of `GET /s/{token}/card.png` is `1080x1920`, where it was `1080x1620`; `variant` takes `page` and `page-tall`; and a server with too many pictures waiting answers `503`. The share page shows the same picture with the names as text and no longer replays the solve. `POST /games/{id}/share` answers `cardUrl` too. An older app sends and shows the new picture as it did the old. Amended 2026-12-30 (REST only, additive, no version bump): a browser is a third kind of device (section 12d). `POST /devices` takes `platform: "web"` where notifications in browsers are on, and `POST /devices/forget` takes a browser's address. `GET /me` and `PATCH /me` return `phoneNotified`; an older client ignores it, and an older server omits it, which reads as false. A phone sends and is sent what it was. Amended 2026-12-30 (REST only, no version bump): schema 2 of a puzzle being made (section 12c), in which a black square can be a suggestion. The server took schema 2 one release before any client sent it. A client from before that release says that such a puzzle needs a newer Crossy, and writes nothing over it. Amended 2026-12-30 (REST only, additive, no version bump): puzzle files (section 12). `POST /puzzles` takes the formats `puz` and `ipuz`, answers `leftOut`, and refuses with six more codes; `ClientPuzzle` gains optional `note` and `copyright`. An older client ignores the fields and shows the puzzle without them. Amended 2026-12-30 (REST only, additive, no version bump): `GET /games/{id}` gains `puzzleFrom`, where the puzzle came from and whether the caller added it, by which a client offers Print (section 12). An older client ignores the field; an older server omits it, and Print is then not offered. Amended 2026-12-30 (REST only, additive, no version bump): what a puzzle ends with is shown (section 12). `GET /games/{id}/ending` joins the routes, for a member and for a screen seat, and answers only for a completed game. An older client never asks and shows its finish as it did. Amended 2027-01-01 (additive, no version bump): a letter may carry the hand it was written in (D54). `placeLetter` and `cellSet` gain optional `hand`, the board cell gains optional `h`, the overlay entry carries `hand`, and an event of `GET /games/{id}/keystrokes` gains optional `hand`. A hand that does not read is dropped and its letter stands. An older client ignores all of it and shows the letter in print; an older server ignores `hand`. Amended 2027-01-02 (additive, no version bump): a `cellSet` that leaves the board full and wrong carries optional `fullButWrong` (section 6). An older client ignores it, and an older server omits it, which says nothing.
