---
status: normative
---

# Party vectors

Status: one file, `playback.json`, written before the code it pins (CLAUDE.md, PROTOCOL.md
section 13).

- `playback.json` pins `stepPlayback`, the one pure function the session runs on a
  `movePlayback` (PROTOCOL.md section 9a). Its reader arrives with `packages/party`, which
  the session imports; until then nothing executes it.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any
implementation. The law for every term below is PROTOCOL.md section 9a.

`stepPlayback` is ported nowhere. Only the session decides where the room is, the same
posture as the engine's authority over the board, so the file has no Swift or Kotlin
reader. The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners
in `packages/engine`, iOS and Android never glob it and need no skip-list entry.

Two more files are coming to this folder, each in its own change:

- `follow.json`: the follower's fold on every device: its modes, `rev` ordering, prediction
  and its resolution, and what a cue does to a screen, as abstract effects (no durations).
  Its readers are `packages/party` on the web, a Foundation-only Swift target and a JVM-pure
  Kotlin module.
- `seat.json`: the screen seat's gate, message type by connection kind to accept or drop,
  with the seat's handshake, pairing and `board.screens`.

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
  - `seatConnected`: whether any screen seat socket is connected to the room. A seat sender
    always comes with `true`; the step never sees a seat sender with `false`.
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

## INV-6

Nothing here carries a letter or a solution: user ids, revs, row indices, fingerprints,
two states, four vias and nonces.

## Layout

```
vectors/
  party/
    README.md       this file
    playback.json   stepPlayback: playback, command and sender to the next state and notice
```

`playback.json` is a bare array of cases, UTF-8, prettier-formatted, in the house case
shape (`name`, `intent`, `given`, `when`, `then`). Each case's name cites PROTOCOL.md
section 9a.
