---
status: normative
---

# Party vectors

Status: two files, each written before the code it pins (CLAUDE.md, PROTOCOL.md section
13).

- `playback.json` pins `stepPlayback`, the one pure function the session runs on a
  `movePlayback` (PROTOCOL.md section 9a). Its reader arrives with `packages/party`, which
  the session imports; until then nothing executes it.
- `seat.json` pins the screen seat (PROTOCOL.md section 12b): the frame gate by connection
  kind, the seat's handshake order and expiry, `board.screens`, and how a pairing code is
  read. Its gate, handshake and screens cases are read by the session's seat path; its code
  cases by every reader of a code. Until those land, `packages/protocol` holds every case to
  the seat types.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any
implementation. The law for every term below is PROTOCOL.md section 9a, and section 12b for
`seat.json`.

`stepPlayback` is ported nowhere. Only the session decides where the room is, the same
posture as the engine's authority over the board, so the file has no Swift or Kotlin
reader. The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners
in `packages/engine`, iOS and Android never glob it and need no skip-list entry.

One more file is coming to this folder, in its own change:

- `follow.json`: the follower's fold on every device: its modes, `rev` ordering, prediction
  and its resolution, and what a cue does to a screen, as abstract effects (no durations).
  Its readers are `packages/party` on the web, a Foundation-only Swift target and a JVM-pure
  Kotlin module.

## The step (`playback.json`)

```
stepPlayback(prev, command, ctx) -> { next, notice } | { drop: true }
```

- `prev`: the room's playback, `null` or `{ rev, touchRev, fp, row, state, by }`
  (PROTOCOL.md section 9a, `board.playback`). `touchRev` is the `rev` of the last accepted
  press, scrub or release.
- `command`: the `movePlayback` frame as it arrived, `{ type, fp, row, state, via, nonce }`,
  plus `since` on a cue: the `rev` of the playback the cue's sender is pacing. It is not
  pre-validated: the step owns every field rule, so a malformed field is a case here.
- `ctx`: what the session knows about the sender and the room, as data (no clock, no IO):
  - `status`: the game's status, `ongoing`, `completed` or `abandoned`.
  - `sender`: `{ kind: "member", userId, mayDrive }` or `{ kind: "seat" }`. `mayDrive` is
    the session's answer to whether this member may move the room (PROTOCOL.md section 9a:
    a member at completion).
  - `seatConnected`: whether a screen seat with the play-log entitlement is connected to the
    room, which is `board.screens > 0` (PROTOCOL.md section 12b; a seat without the
    entitlement is never counted, and `seat.json` pins the count). A seat sender always comes
    with `true`; the step never sees a seat sender with `false`.
- The result: `{ next, notice }` on an accepted command, where `next` is the new playback
  and `notice` the `playback` frame every connection receives, or `{ drop: true }`.

### Case shape

```json
{
  "name": "§9a: ...",
  "intent": "what the case pins, in prose",
  "given": { "playback": null },
  "when": [
    {
      "ctx": {
        "status": "completed",
        "sender": { "kind": "member", "userId": "u1", "mayDrive": true },
        "seatConnected": false
      },
      "command": {
        "type": "movePlayback",
        "fp": "12-0a1b2c3d",
        "row": 0,
        "state": "playing",
        "via": "press",
        "nonce": "n1"
      }
    }
  ],
  "then": {
    "steps": [
      {
        "next": {
          "rev": 1,
          "touchRev": 1,
          "fp": "12-0a1b2c3d",
          "row": 0,
          "state": "playing",
          "by": "u1"
        },
        "notice": {
          "type": "playback",
          "rev": 1,
          "touchRev": 1,
          "fp": "12-0a1b2c3d",
          "row": 0,
          "state": "playing",
          "by": "u1",
          "via": "press",
          "nonce": "n1"
        }
      }
    ],
    "playback": {
      "rev": 1,
      "touchRev": 1,
      "fp": "12-0a1b2c3d",
      "row": 0,
      "state": "playing",
      "by": "u1"
    }
  }
}
```

- `when` is the commands in the actor's mailbox order, each with its own `ctx`. A reader
  folds them: the first step's `prev` is `given.playback`, and each later step's `prev` is
  the last accepted `next`, unchanged by a drop.
- `then.steps` has one entry per `when` entry: the step's result, `{ next, notice }` or
  `{ drop: true }`. `then.playback` is the playback after the last step.
- A reader deep-equals each step's result and the final playback against `then`, the
  endgame family's rule and not the v1 assertion rule: every field is asserted, so a step
  that let an unknown field into the state fails.
- A command may lack a field or carry the wrong type; that is the case's point. A reader
  passes the command to the step as parsed JSON and never fills a default.

### Reading the cases

- Fingerprints are `vectors/endgame/log-rows.json`'s shape, `<n>-<hash>`. The cases use
  `12-0a1b2c3d` (rows 0 to 11) and `13-7e5f9a01` (rows 0 to 12, a newer build). Neither is
  the fingerprint of a real log; the step reads `n` and compares the strings, nothing more.
- A drop carries no reason. So each drop case differs from an accepted case by the one
  field or sender its `intent` names: every malformed-field case is one field away from
  u2's accepted press at row 7 (a malformed `since`, from the seat's accepted cue at row
  5), and each sender or status case keeps an otherwise legal
  command. A step that drops for the wrong reason still passes such a case, but the
  accepted twin fails a step that drops too eagerly.
- Some rules are this file's precision on top of the design, and a reviewer should know
  them: from `null` only a press is accepted; a scrub carries `paused` and a cue `playing`;
  `row` must be under the fingerprint's row count `n`; and a cue's `since` must lie from
  `touchRev` to `rev`, so a cue in flight across a touch is dropped while cues never
  invalidate each other. `since` on a press, scrub or release is ignored, whatever it holds.

## What is not pinned, and why

- **Rate limits.** PROTOCOL.md section 9a caps each socket at 4 scrubs a second and 10
  presses, releases and cues a second in a separate bucket. The step is pure and has no
  clock, and the limits are a gate in front of it, per socket, in the session's socket
  layer, the same place `moveCursor`'s and `react`'s caps live (section 9). A vector of
  timestamps would pin a window shape the protocol leaves to the session (fixed window or
  token bucket both meet "at most 4 per second"). The session's tests pin them.
- **`rev` across a restart.** `rev` is per actor and starts over with the actor; the reset
  is the reconnect snapshot's job (PROTOCOL.md section 9a), outside a pure step.
- **Seats apart.** The step does not know which seat sent a cue, and does not need to: a
  cue only moves the room forward within the touch it paces, so two seats never fight (the
  `two seats` case).
- **How a screen follows.** Glides, holds, prediction, the "out of date" state: coming in
  `follow.json`.

## The screen seat (`seat.json`)

A bare array of cases in the house shape (`name`, `intent`, `given`, `when`, `then`). Four
groups share the file, and a case's `when` names its group: `frame` is the gate, `gameId` with
`hello` the handshake, `sockets` the screens count, `code` the code reader. Each name starts
`§12b <group>: `. A reader deep-equals its result against `then`, as for `playback.json`.

### The gate

```
gateFrame(connection, frame) -> { accept: true } | { drop: true } | { reply: error } | { close: error }
```

- `given.connection`: `{ kind: "member", role }` with `role` one of `host`, `solver`,
  `spectator`, or `{ kind: "seat", standing, entitled }` with `standing` one of `live`,
  `revoked`, `expired` (where the seat stands as the session knows it when the frame arrives)
  and `entitled` whether it holds the play-log entitlement (PROTOCOL.md section 12b), which
  decides whether its cue passes.
- `when.frame`: a well-formed frame as parsed JSON. Malformed frames are section 11's
  drop-and-log for everyone and are not cases here; the gate reads `type`, a seat's
  `movePlayback`'s `via`, and `commandId`.
- `then.outcome`: `accept` lets the frame through to its handler, whose own rules still decide
  it (the engine, `stepPlayback`); `drop` sends nothing; `reply` is a non-fatal error frame and
  `close` a fatal one followed by close `1008`. An error is written `{ type: "error", code,
fatal, commandId? }`, without `message`, which is free prose.

The cases are the full matrix: seven connections (three roles; a live seat with and without
the entitlement; a revoked and an expired seat) by fourteen frames (the four mutations, `moveCursor`, `react`, `movePlayback` with each
`via`, `heartbeat`, `requestSync`, a second `hello`, an unknown type), plus a seat's
`movePlayback` with `via` `Cue` and with no `via`.

```json
{
  "name": "§12b gate: a live screen seat sends placeLetter: gets ROLE_FORBIDDEN",
  "intent": "...",
  "given": {
    "connection": { "kind": "seat", "standing": "live", "entitled": true }
  },
  "when": {
    "frame": {
      "type": "placeLetter",
      "commandId": "c1",
      "cell": 0,
      "value": "A"
    }
  },
  "then": {
    "outcome": {
      "reply": {
        "type": "error",
        "code": "ROLE_FORBIDDEN",
        "fatal": false,
        "commandId": "c1"
      }
    }
  }
}
```

### The handshake

```
admitSeat(world, gameId, hello) -> { admit: { self, entitled } } | { close: error }
```

- `given`: what the server reads, as data. `now` is the clock. `games` maps each game that
  exists to `{ completedAt, abandonedAt }`. `seats` are the seat rows, each `{ seatId, gameId,
tokenHash, pairerJoinedAt, createdAt, expiresAt, revokedAt }`, `expiresAt` always
  `createdAt` plus 12 hours and `pairerJoinedAt` the pairer's `joined_at` copied at pairing.
- `when`: the socket's path `gameId` and its first frame, `hello`, as parsed JSON.
- `then`: `admit` with the `welcome.self` the seat gets and its play-log entitlement, or
  `close` with the fatal error. `entitled` is the session's, never on the wire: it is the
  gate's `entitled` for every later frame and whether `board.screens` counts the seat.

`tokenHash` is real: the lowercase hex SHA-256 of the token's ASCII bytes, so a reader hashes
`hello.seat` and looks it up, exactly as the session will. The test tokens are 43 characters
of base64url padded with `x`. The cases pin each step of section 2's seat order against the
next (a case that fails two checks answers the earlier), both expiry bounds at and one second
inside their edges, the earlier bound winning, and the entitlement (a pairer in at completion,
at its very instant, one second after, and an abandoned game). Every case is a seat `hello`, plus the two
credential-shape refusals (both `token` and `seat`, neither); the member path's checks are the
session's existing tests. Every case assumes a room inside its idle grace: the `1013` refusal
of a room with no member needs a clock and is the session's to test.

### The screens count

- `given.open`: seat sockets already open, oldest first, `[{ socket, seatId, entitled }]`.
- `when.sockets`: socket events in order, `{ open: { socket, seatId, entitled } }` or
  `{ close: { socket } }`.
- `then.steps`: per event, `{ notices, closes }`. `notices` is every room-wide notice the
  event causes: `[]` or one `{ type: "screens", count }`. `closes` is the sockets the session
  closes because of it: a seat's oldest when a fourth opens, else `[]`.
- `then.screens` is `board.screens` after the last event: the entitled seats holding a socket.
  The step's `seatConnected` is `screens > 0`, so it needs no field of its own.

A seat's socket never causes `playerConnected` or `playerDisconnected`, which is why
`notices` lists everything the event sends and holds only `screens`.

### The code reader

`when.code` is a typed or scanned string, exactly as received; `then` is `{ code }`, the
canonical six characters, or `{ invalid: true }`. The cases cover the alphabet's exclusions,
length, the `/tv/{code}` link, grouping and padding, and three INV-1 traps: a long s (U+017F),
which Unicode casing would turn into `S`, a fullwidth letter, and a no-break space.

### What `seat.json` does not pin, and why

- **The REST routes and their order of checks.** Pairing, polling, redemption, revocation and
  the seat's reads are the API's, with a database behind them; its tests pin them against
  PROTOCOL.md section 12b.
- **Rate limits and timers.** The 45 s liveness timeout, the expiry timer, the 2 h idle grace
  and its `1013` refusal, and the REST limits need a clock. The session's and the API's tests pin them.
- **How a revocation reaches the session.** The membership-changed signal is a hint; the
  re-read it triggers is what the gate's `revoked` standing stands for.

## INV-6

Nothing here carries a letter or a solution: user ids, revs, row indices, fingerprints,
two states, four vias and nonces. `seat.json` adds seat ids, token hashes, timestamps, error
codes, counts and pairing codes; its frames carry a single sample letter `A`, a value typed
into a cell, never a solution.

## Layout

```
vectors/
  party/
    README.md       this file
    playback.json   stepPlayback: playback, command and sender to the next state and notice
    seat.json       the screen seat: gate, handshake, screens count, code reader
```

Both files are bare arrays of cases, UTF-8, prettier-formatted, in the house case shape
(`name`, `intent`, `given`, `when`, `then`). Each case's name cites its PROTOCOL.md section:
9a for `playback.json`, 12b for `seat.json`.
