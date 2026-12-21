---
status: normative
---

# Flare vectors

Status: two files, `relay.json` and `receive.json`, each written before the code it pins
(CLAUDE.md, PROTOCOL.md section 13). The law is PROTOCOL.md section 9 (the flare) and
sections 5 and 6 (the rows). How a device shows a flare is `design/solve/FLARE.md`, and no
vector pins it.

- `relay.json` pins what the session does with a `flare` frame: which frames it relays and
  which it drops, the role and status gates, the limit of one per person per 5 seconds, the
  exact notice, and who receives it. Its readers are `packages/protocol`, which runs every
  case through the codec and `stepFlare`, and the session, which runs every case through the
  seat gate and a real game actor with one recording socket per entry in `given.sockets`.
- `receive.json` pins how a device decodes a `flare` notice. Its readers are every decoder:
  `packages/protocol` for the web and the TV, then iOS and Android, each reading the file by
  path.

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never
glob it and need no skip-list entry.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any implementation.

Every `then` here is exact: an expected object is deep-equal to the result, so a key absent
from it must be absent from the result. This is the reactions family's rule, not the v1
assertion rule: a relayed notice must carry nothing the sender added.

## The relay (`relay.json`)

A case is one room and a sequence of frames, each from one socket at one time.

- `given.grid`: `{ cols, rows, blocks }`, the puzzle's geometry. Every case uses the shared
  5 by 4 fixture with black squares 2, 6 and 13 (PROTOCOL.md section 13).
- `given.status`: `ongoing`, `completed` or `abandoned`.
- `given.sockets`: the room's open sockets, in order. A member socket is
  `{ socket, kind: "member", userId, role }`; one user may hold several. A screen seat is
  `{ socket, kind: "seat" }`, a live seat holding the play-log entitlement or not, which the
  flare does not read.
- `when`: the frames, each `{ from, at, frame }`. `from` names a socket. `at` is the server
  clock in epoch milliseconds, as data (INV-9). `frame` is the parsed JSON of the frame, not
  pre-validated: a frame the codec rejects is in scope, because the wire sees the same
  nothing.
- `then.steps`: one per frame, in order. `{ "drop": true }` is a frame that changes nothing
  and sends nothing. Otherwise `{ notice, to }`: `notice` is the exact `flare` frame sent, and
  `to` lists every socket it is sent to, in `given.sockets` order.

The rules, from PROTOCOL.md section 9:

1. **Shape.** A `cell` that is not an integer, or a `direction` that is not exactly `across`
   or `down` (ASCII, INV-1), makes a malformed frame (section 11): dropped and logged, never
   answered. Unknown fields are ignored and never relayed (section 3).
2. **The square.** A `cell` out of range or on a black square is dropped silently.
3. **The sender.** Host and solver may flare. A spectator's flare is dropped. A screen seat's
   is dropped by the seat gate (section 12b) and again by the step.
4. **The game.** Only an `ongoing` game takes a flare.
5. **The limit.** At most one relayed flare per user in any 5,000 ms, across all of that
   user's sockets: a flare passes when the user's last relayed flare was at least 5,000 ms
   before it. A dropped flare, for any reason, never starts or extends the window.
6. **The fan-out.** A relayed flare is sent to every socket of the room except the one that
   sent it: the sender's other sockets, every member whatever their role, and every screen
   seat. It is `{ type: "flare", userId, cell, direction }`, with the sender's `userId` and
   the frame's `cell` and `direction`.

Not pinned here, and pinned by the session's tests instead: a flare never moves the sender's
recorded cursor and never appears in a `welcome` or `sync` snapshot. The `cell` need not be
the sender's cursor: the session never compares them.

## The notice (`receive.json`)

- `frame`: a server frame whose `type` is `flare`, as parsed JSON.
- `then.notice`: the decoded notice, exactly: `{ type, userId, cell, direction }`.
- `then.malformed`: `true` when the frame must not decode. A device drops and logs it
  (section 11), and never acts on it.

The codec checks shape only. Whether `cell` is a playable square of the puzzle the device
holds is the device's check, and a device ignores a flare that names one it cannot show
(`design/solve/FLARE.md`).

## INV-6

A flare is a user id, a square and a direction. No case holds a letter, and the notice has
nowhere to put one.

## Layout

```
vectors/
  flare/
    relay.json     the session: shape, square, sender, game, limit, fan-out
    receive.json   every decoder: the notice's shape
```
