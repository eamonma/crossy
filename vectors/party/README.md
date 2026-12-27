---
status: normative
---

# Party vectors

Status: four files, `playback.json`, `follow.json`, `seat.json` and `screen-options.json`, each
written before the code it pins (CLAUDE.md, PROTOCOL.md section 13).

- `playback.json` pins `stepPlayback`, the one pure function the session runs on a
  `movePlayback` (PROTOCOL.md section 9a). Its reader arrives with `packages/party`, which
  the session imports; until then nothing executes it.
- `follow.json` pins `follow`, the follower's fold on every device: its modes, `rev`
  ordering, prediction and its resolution, and what a cue does to a screen, as abstract
  effects with no durations. Its readers are `packages/party` on the web, a Foundation-only
  Swift target and a JVM-pure Kotlin module; until they exist, `packages/protocol`'s
  `follow.test.ts` holds its shapes to the types in `follow.ts`.
- `seat.json` pins the screen seat (PROTOCOL.md section 12b): the frame gate by connection
  kind, the seat's handshake order, expiry and entitlement, `board.screens`, the seat's
  REST reads, and how a pairing code is read. Its gate, handshake and screens cases are read
  by the session's seat path, its reads cases by the API, its code cases by every reader of a
  code. Until those land, `packages/protocol` holds every case to the seat types.
- `screen-options.json` pins `stepScreenOptions`, the pure function the session runs on a
  `setScreenOptions` (PROTOCOL.md section 9b): what the room's TV shows on demand. Its reader is
  `packages/party`, which the session imports; `packages/protocol` holds its shapes to the
  types in `screen-options.ts`.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any
implementation. The law for every wire term below is PROTOCOL.md section 9a, and section 12b
for `seat.json`; the follower's own terms are defined in its section here.

`stepPlayback` is ported nowhere. Only the session decides where the room is, the same
posture as the engine's authority over the board, so the file has no Swift or Kotlin
reader. The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners
in `packages/engine`, iOS and Android never glob it and need no skip-list entry.

## The step (`playback.json`)

```
stepPlayback(prev, command, ctx) -> { next, notice } | { drop: true }
```

- `prev`: the room's playback, `null` or `{ rev, touchRev, fp, row, state, by }`
  (PROTOCOL.md section 9a, `board.playback`), plus `word`, `{ dir, num }`, while a word is
  shown. `touchRev` is the `rev` of the last accepted press, scrub or release.
- `command`: the `movePlayback` frame as it arrived, `{ type, fp, row, state, via, nonce }`,
  plus `since` on a cue: the `rev` of the playback the cue's sender is pacing, and `word` on
  a paused press that shows one. It is not pre-validated: the step owns every field rule, so
  a malformed field is a case here.
- `ctx`: what the session knows about the sender and the room, as data (no clock, no IO):
  - `status`: the game's status, `ongoing`, `completed` or `abandoned`.
  - `sender`: `{ kind: "member", userId, mayDrive }` or `{ kind: "seat" }`. `mayDrive` is
    the session's answer to whether this member may move the room (PROTOCOL.md section 9a:
    a member at completion).
  - `seatConnected`: whether a screen seat with the play-log entitlement is connected to the
    room, which is `board.screens > 0` (PROTOCOL.md section 12b; a seat without the
    entitlement is never counted, and `seat.json` pins the count). A seat sender always comes
    with `true`; the step never sees a seat sender with `false`.
  - `words`: the puzzle's words, `{ across, down }`, each the ascending clue numbers of
    that direction. The session reads them from the puzzle; a shown word that is not one of
    them is dropped. Every case uses `{ across: [1, 4, 5], down: [1, 2, 3] }`.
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
        "seatConnected": false,
        "words": { "across": [1, 4, 5], "down": [1, 2, 3] }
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
  A `word` anywhere but a paused press drops the whole command rather than being ignored,
  and a cue keeps the word it finds (there is none: a word is up only while paused, and a
  cue is accepted only while playing).
- The shown-word cases are named `§9a: show a word: `. Each drop among them is one field
  away from u2's accepted paused press of 4 Across at row 7, or from u1's accepted cue to
  row 10, and most carry that accepted twin as a later step.

## What the step does not pin, and why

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
- **How a screen follows.** Glides, holds, prediction, the "out of date" state: `follow.json`,
  below.

## The follower (`follow.json`)

```
follow(config, state, input) -> { state, effects }
```

Every device that shows the room's replay runs this fold: each phone, each tab, each TV. It
is pure. It has no clock: the two times it knows arrive as inputs, "2 s passed without this
echo" and "this hold has lasted long enough". It makes no nonces: one arrives with every input that may send. Its effects say
where to go and in what order, never how long it takes, so each platform keeps its own
durations, curves and looks (`design/post-game/ENDGAME.md` ruling 7) and the three
platforms still follow the room alike. The types are `packages/protocol/src/follow.ts`.

### Config, state, inputs, effects

- `config`, constant while the fold runs:
  - `self`: `{ kind: "member", userId }` or `{ kind: "screen" }`, a paired TV's seat.
  - `log`: `{ fp, rows }`, this device's fingerprint and its rows as kinds in the shared
    index (`word`, `pick`, `end`; `vectors/endgame/log-rows.json`), or `null` for a member
    who joined after completion, who has no keystrokes and so no rows.
  - `reduceMotion`: the device follows by pick and never glides.
- `state`, every field asserted:
  - `mode`: `alone` (Watching together off: the player is the person's, nothing is sent),
    `following` (the screen mirrors the room and the person's transport drives it) or
    `out` (the person stepped out; the pill offers the way back). A screen is always
    `following`.
  - `screens`: connected screen seats, as the room last said.
  - `lastRev` and `room`: the last applied playback and its `rev`, `0` and `null` before any.
    `room` carries `word` while one is shown, as `board.playback` does.
  - `pending`: nonces of this device's touches sent and not yet echoed, oldest first.
  - `myTouchRev`: the `rev` of this device's last echoed touch, or `null`.
  - `at`: the row the fold last knew the player at.
  - `holding`: the pick the player is held at, or `null`.
  - `paceLost`: a hold lapsed with no cue, so nothing is held until the pace shows it is back.
  - `dragging`: the finger is on the log.
  - `peek`: `null`, or `{ moved }` while a word's view is open.
- `input`, one of:
  - `{ type: "touch", touch, nonce }`: the person touched the player. `touch` is the
    endgame player's handle's classification (`apps/web/src/endgame/playerHandle.ts` on the
    web): `press { row, state }`, `scrub { row }`, `release { row, state }`, `browse { row }`,
    `peekOpen`, `peekClose`. Each platform maps its own gestures and rows to these. Two more
    come from the phone's word view, not the player: `showWord { word }`, its Show on TV, and
    `closeWord`, its Close. They carry no row.
  - `{ type: "notice", notice }`: a `playback` frame. `{ type: "snapshot", playback }`: a
    `welcome` or `sync` arrived with `board.playback`.
  - `{ type: "reached", row, nonce }`: the player, playing, arrived at a pick row or the end
    row. Never sent for a word row.
  - `{ type: "watching", on }`: the Watching together toggle.
  - `{ type: "pill", choice }`: one of the pill's two choices, `back` or `playFromHere`.
    Play from here also carries `row`, the player's row, and a `nonce`.
  - `{ type: "screens", count }`: the room's count of connected screen seats changed. Its
    wire comes with the screen seat; here it is only a number.
  - `{ type: "echoLate", nonce }`: 2 s passed since that touch was sent, as the platform
    measures it.
  - `{ type: "holdLapsed", row }`: the hold at that row has lasted as long as the platform
    waits for a cue. The fold pins that the input exists, not its length.
- `effects`, in order, each one of:

| Effect                                     | The platform                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `{ glideTo: row, then }`                   | travels to the row, then plays (`then: "play"`) or rests (`"pause"`)                                               |
| `{ stepTo: row, then }`                    | the same, landing at once (Reduce Motion)                                                                          |
| `{ holdAtPick: row }`                      | stays on the pick past its floor until released                                                                    |
| `{ releaseHold: row }`                     | plays on from the held pick                                                                                        |
| `{ catchUpAfterFloor: row }`               | finishes the current pick's floor, travels through the routine rows to the row and plays on; at the end row, rests |
| `{ showPill: true }`, `{ hidePill: true }` | shows or hides the out pill (Back to the room, Play from here for everyone)                                        |
| `{ nameMover: userId }`                    | says who moved the room                                                                                            |
| `{ send: movePlayback }`                   | sends the command, exactly                                                                                         |
| `{ outOfDate: true \| false }`             | says this device's rows differ from the room's, or agree again                                                     |
| `{ showWord: word, by }`                   | a screen opens the word, saying who showed it; for the word already open, plays it again                           |
| `{ hideWord: true }`                       | a screen closes the word                                                                                           |
| `{ wordShown: word, by }`                  | a member's phone says the word is up on the room's screens, and who showed it; it never opens the word             |
| `{ wordCleared: true }`                    | a member's phone says the word is down                                                                             |

### The rules

The terms: **out of date** holds when `log` and `room` are both non-null and `room.fp`
differs from `log.fp`. **The room's position** is `room.row` and `room.state`, or the end row
at rest when `room` is `null`: a room nobody pressed rests every screen on the finished
board. **Move to the room** is `{ glideTo }` to the room's position with `then` from its
state, or under Reduce Motion `{ stepTo }` to the last pick or end row at or before it (row
0 when there is none); it sets `at` to that row and clears `holding`. **Name the mover** is
`{ nameMover: room.by }`, unless `by` is the member itself. A member **steps out**: `mode`
becomes `out`, `pending` empties, the hold, peek and finger clear, and `{ showPill }`.

**Ordering** (PROTOCOL.md section 9a, what a client may assume):

1. A notice whose `rev` is at most `lastRev` is discarded whole: no change, no effect.
2. Otherwise `room` becomes the notice less `type`, `via` and `nonce`, and `lastRev` its
   `rev`. A cue on this device's rows (`fp` equal to `log.fp`) clears `paceLost`, in any
   mode: the pace is alive. A snapshot sets both from `board.playback` (`0` for `null`) whatever `lastRev` was,
   empties `pending` (nothing is re-sent) and sets `myTouchRev` to `null` (a reconnecting
   pacer is just a member until it touches again).
3. When either changes out of date, the first effect is `{ outOfDate }` with its new value,
   in any mode. A device with no `log` is never out of date and does nothing more.
4. A notice whose `nonce` is in `pending` is this device's echo. It and every nonce before
   it leave `pending`: one socket's commands are accepted in order, so an earlier nonce
   with no echo was dropped. A touch's echo sets `myTouchRev` to its `rev`. An echo moves
   nothing.

**Following a notice or snapshot.** An `alone` or `out` member stops after ordering. A
`following` member or a screen then stops if the notice was its echo, if `pending` is not
empty (a notice that arrives before an echo was ordered before that touch, which replaces
it), or if `dragging` (the person's own finger wins on their screen). Otherwise, the first
that applies:

1. Out of date: a member steps out; a screen stays where it is.
2. A peek is open: a touch notice or a snapshot sets `peek.moved`; nothing moves now.
3. A snapshot: move to the room. A press, scrub or release: move to the room and name the
   mover. A cue: the cue rule.

**The cue rule**, for a room that is playing, with `r` its row. Holding at `p`: `r` equal
to `p` releases it with `{ releaseHold: p }`, and `r` past `p` ends the hold with
`{ catchUpAfterFloor: r }`. Not holding: `r` past `at` catches up the same way. Either
catch-up sets `at` to `r`. Anything else does nothing.

**Touches.** A screen, or a device with no `log`, ignores every touch. Otherwise a touch
with a row sets `at`, and an `alone` or `out` member does nothing more: those touches are
the person's own. A `following` member:

- `press`: sends a press with its row and state.
- `scrub`: puts the finger down and sends a scrub, always `paused`. With `room` `null` it
  sends nothing, since only a press starts the room.
- `release`: lifts the finger and sends a release with its row and state; with `room`
  `null`, a press instead, which starts the room where the drag ended.
- `browse`: steps out.
- `peekOpen`: opens the peek, `{ moved: false }`. `peekClose`: closes it, and with
  `pending` empty, moves to the room and names the mover if it moved, else applies the cue
  rule to `room.row` (a cue may have come while it was open).

Every send is `{ type: "movePlayback", fp: log.fp, row, state, via, nonce }` with the
input's nonce, which joins the end of `pending`. A press, scrub or release clears `holding`.

**Show on TV and Close.** `showWord` and `closeWord` act on the room's screens, not the
player, so a member sends them from any mode; a screen and a device with no `log` ignore them
as they do every touch, and so does an out-of-date member: a send speaks its own rows, and a
press on them would re-anchor the room, which only Play from here does. Each is a paused press
that keeps the room where it is, at `room.row`, or at the end row when `room` is `null` (the
press starts the room on the finished board). Its send is `{ type: "movePlayback", fp:
log.fp, row, state: "paused", via: "press", word, nonce }`; Close's is the same without
`word`. The nonce joins `pending` and `holding` clears.

- `showWord`: after the send, a `following` member moves to that row to rest, a
  `{ glideTo }` or under Reduce Motion a `{ stepTo }` to the pick at or before it, as moving
  to the room does; an open peek stays as it is, since the phone's own touch is not another
  member's move. Last, `{ wordShown: word, by }` with `by` this member: the sender is told at
  once.
- `closeWord`: with no word on `room` and `pending` empty it does nothing, so a Close that
  comes after someone pressed play never pauses the room. Otherwise, after the send,
  `{ wordCleared: true }`. Nothing moves: the phone already rests where the word was shown.

Their echoes are echoes: they move nothing and name no one. Their word effects follow the
shown-word rule below, so an echo says again what the touch already told.

**Pacing.** A screen paces whenever it follows. A member paces when no screen is connected
and `myTouchRev` equals `room.touchRev`: the device whose touch the room is playing, so a
second tab of the same person does not. On `reached` the fold sets `at`; then a `following`
member or a screen, with `pending` empty, the finger up, no peek, the room playing and in
date:

- A pacer whose row is past `room.row` sends a cue at that row: `via` `cue`, `state`
  `playing`, `since` its `lastRev`. A pacer never holds.
- Anyone else holds (`{ holdAtPick: row }`) when a screen is connected, `paceLost` is false,
  the row is a pick and past `room.row`. With no screen nothing holds: the pacer is a phone that may sleep,
  and a held room would wait for it forever, so followers play on and re-align on the next
  touch. A screen's connection is known (`screens`), so its pace is safe to wait for.

**The toggle.** A screen and a device with no `log` ignore it, as they do the pill. On from
`alone`: out of date, step out; else `following` and move to the room. Off from `following`
or `out`: `{ hidePill }` if out, `{ releaseHold }` if holding, then `alone` with `pending`,
hold, finger and peek cleared. Anything else does nothing.

**The pill**, only while `out`. Back to the room: out of date, nothing (the room's rows are
not this device's); else `following`, `{ hidePill }` and move to the room. Play from here for
everyone: `following`, `{ hidePill }` and a press at the input's row, `playing`, with
`pending` the input's nonce alone and `at` that row. It is allowed out of date: it is the one
way a device re-anchors a room to its own rows (PROTOCOL.md section 9a, rule 5).

**Screens.** `screens` becomes the count and `paceLost` clears: a screen that left or came
back paces afresh. At 0, a hold is released.

**A lapsed hold.** `holdLapsed` for the row being held releases it (`{ releaseHold: row }`)
and sets `paceLost`, so the player plays on at its own pace and later picks do not hold. A
screen that is out of date, has no rows or has stopped sends no cue, and a hold must not
wait for it forever. Catch-up is unchanged: a cue that comes later still brings a follower
behind up to it. `holdLapsed` with nothing held, or for another row, does nothing.

**A shown word.** An applied notice or snapshot may change the word: for every device,
whatever its mode, rows, pending touches, finger or peek, since a word is the puzzle's and
not the log's. Its effect is the step's last. A screen emits `{ showWord: word, by }` when the
new room carries a word, from a notice always (a new `rev` with the same word plays it again)
and from a snapshot unless the room it replaces carried the same word at the same `rev` (a
reconnect does not replay it); and `{ hideWord: true }` when the new room carries none and the
room it replaces carried one. A member emits `{ wordShown: word, by }` and `{ wordCleared: true }`
by the same rule. Nothing else about the word is special: the paused press that shows it is
followed as any press is, so a following phone pauses and names the mover, and an `out` or
`alone` one moves nowhere.

**A late echo.** `echoLate` for a nonce not in `pending` does nothing. Otherwise it and every
nonce before it leave `pending`; then, if `pending` is empty, the finger is up and the device
follows, it moves to the room and names the mover, or steps out when out of date.

### Case shape

```json
{
  "name": "follow: ...",
  "intent": "what the case pins, in prose",
  "given": {
    "config": {
      "self": { "kind": "member", "userId": "u1" },
      "log": { "fp": "12-0a1b2c3d", "rows": ["pick", "..."] },
      "reduceMotion": false
    },
    "state": {
      "mode": "following",
      "screens": 0,
      "lastRev": 4,
      "room": { "...": "..." },
      "pending": [],
      "myTouchRev": null,
      "at": 3,
      "holding": null,
      "paceLost": false,
      "dragging": false,
      "peek": null
    }
  },
  "when": [
    {
      "type": "touch",
      "touch": { "kind": "press", "row": 6, "state": "paused" },
      "nonce": "t1"
    }
  ],
  "then": {
    "steps": [
      {
        "effects": [
          {
            "send": {
              "type": "movePlayback",
              "fp": "12-0a1b2c3d",
              "row": 6,
              "state": "paused",
              "via": "press",
              "nonce": "t1"
            }
          }
        ]
      }
    ],
    "state": { "...": "the state after the last input" }
  }
}
```

A reader folds `when` from `given.state` with `given.config`, deep-equals each step's effects,
in order, against `then.steps`, and the final state against `then.state`. Every field is
asserted, so a fold that keeps an extra field in its state fails.

### Reading the cases

- Every case uses one log of 12 rows, fingerprint `12-0a1b2c3d`: picks at 0, 3, 6 and 10, the
  end at 11, word rows between. `13-7e5f9a01` is another build's room. `u1` is this device's
  member. Touch nonces are `t<n>`, reached nonces `c<n>`, other members' `n<n>` and a
  screen's cues `s<n>`.
- A case starts mid-session, its `given.state` already what earlier inputs left. A state
  never holds what the rules could not produce: `lastRev` is `room.rev` or `0`, a hold is
  on a pick, a screen has no `pending`.
- Each `then` was written by hand from these rules, then checked against a throwaway fold
  written separately.
- The shown-word cases are named `follow: show a word: `. Words are 4 and 5 Across. The Swift
  and Kotlin readers run every case.

### What the follower does not pin, and why

- **Durations, curves and looks.** How long a glide, a floor or a hold takes, the TV's
  slower glide, how the pill and the "moved by" line look and how long the line settles
  before naming (so two scrubbers do not flicker): each platform's.
- **Gestures.** Which gesture is a press, a browse or a peek differs by platform (the web's
  board tap skips; iOS and Android open the word). The handle classifies; the fold takes
  the class. The rows of the gesture table that do nothing (hover, reacting, speed) are no
  touch at all and never reach the fold.
- **The scrub's pace.** A client sends a scrub at most every 250 ms (PROTOCOL.md section 9a).
  That spacing needs a clock, so it sits between the fold and the socket. A scrub held back
  there never echoes and resolves like a dropped one.
- **The toggle's default.** Watching together starts on when a screen is in the room and off
  otherwise; the platform picks the starting `mode`. The quiet "the room is playing" line an
  `alone` member sees is read from the state (`alone`, `room.state` playing), not an effect.
- **How long a hold waits.** The platform chooses when to fire `holdLapsed`; the vectors
  pin only what it does.

## The screen seat (`seat.json`)

A bare array of cases in the house shape (`name`, `intent`, `given`, `when`, `then`). Five
groups share the file, and a case's `when` names its group: `frame` is the gate, `gameId` with
`hello` the handshake, `request` the seat's REST reads, `sockets` the screens count, `code` the
code reader. Each name starts `§12b <group>: `. A reader deep-equals its result against `then`,
as for `playback.json`. `packages/protocol`'s `seat.test.ts` checks every handshake, reads and
screens case against section 12b written out a second time, apart from the cases.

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
  it (the engine, `stepPlayback`, `stepScreenOptions`); `drop` sends nothing; `reply` is a non-fatal error frame and
  `close` a fatal one followed by close `1008`. An error is written `{ type: "error", code,
fatal, commandId? }`, without `message`, which is free prose.

The cases are the full matrix: seven connections (three roles; a live seat with and without
the entitlement; a revoked and an expired seat) by fifteen frames (the four mutations, `moveCursor`, `react`, `setScreenOptions`, `movePlayback` with each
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

- `given`: the world, what the server reads, as data. `now` is the clock. `games` maps each
  game that exists to `{ completedAt, abandonedAt }`. `seats` are the seat rows, each
  `{ seatId, gameId, tokenHash, pairedBy, pairerJoinedAt, createdAt, expiresAt, revokedAt }`,
  `expiresAt` always `createdAt` plus 12 hours and `pairerJoinedAt` the pairer's `joined_at`
  copied at pairing. `members` are the memberships, `{ gameId, userId }`, and `denylist` the
  denylist rows, `{ gameId, userId, kickedAt }`: the entitlement reads them.
- `when`: the socket's path `gameId` and its first frame, `hello`, as parsed JSON.
- `then`: `admit` with the `welcome.self` the seat gets and its play-log entitlement, or
  `close` with the fatal error. `entitled` is the session's, never on the wire: it is the
  gate's `entitled` for every later frame and whether `board.screens` counts the seat.

`tokenHash` is real: the lowercase hex SHA-256 of the token's ASCII bytes, so a reader hashes
`hello.seat` and looks it up, exactly as the session will. The test tokens are 43 characters of
base64url padded with `x`. The cases pin each step of section 2's seat order against the next
(a case that fails two checks answers the earlier), the 12-hour expiry at and one second inside
its edge, a game's end moving nothing (a seat admitted 2 hours after completion or abandonment,
one paired hours after completion, and one expired at 12 hours on a completed game), and the
entitlement: a pairer in at completion, at its very instant and one second after; an ongoing
and an abandoned game; a pairer kicked before completion, at its instant and after it; and a
deleted pairer. Every case is a seat `hello`, plus the two credential-shape refusals (both
`token` and `seat`, neither); the member path's checks are the session's existing tests. Every
case assumes a room inside its idle grace and under its handshake limits: the `1013` refusals
need a clock and are the session's to test.

### The reads

```
readAsSeat(world, request) -> { status, error? }
```

- `given`: the handshake's world, each game also carrying its `inviteCode` and `firstFillAt`
  (`game_state.first_fill_at`: when the first letter was placed, null while none has been).
  One world serves every reads case: `g1` completed an hour ago, `g2` is ongoing past its
  first letter, `g3` was abandoned before any letter, `g4` is ongoing in the lobby, and the
  seats cover an entitled pairer, a later joiner, a revoked seat, an expired one, pairers
  kicked before and after completion, and a seat in the lobby.
- `when.request`: `{ method, path, authorization }`, `path` naming a concrete game and
  `authorization` the whole header.
- `then`: the API's `status`, and `error`, the REST code, when it refuses. A served game view
  also gives `inviteCode`, the game's code in the lobby (ongoing, `firstFillAt` null), else
  `null`, and the game's own `completedAt` and `abandonedAt`, as a member reads them.

The cases pin the four routes a seat credential reaches and a refusal on others (the analysis
bundle, a share link, a join, the room menu), a seat token sent as `Bearer`, the check order
on the game routes, and the rules this group exists for: the picks and the play log of a game
that has not completed are `GAME_NOT_FOUND`, checked before the entitlement, and the game view
carries the invite code in the lobby only, still `200` with `inviteCode: null` once a letter
is placed or the game ends. `DELETE
/screens/self` is `204` for every seat its token names, revoked and expired included, and
`401` only for a token that names none.

### The screens count

```
foldScreens(state, event) -> { notices, closes }
```

- `given`: `entitled`, each seat's entitlement by `seatId`; `open`, the seat sockets already
  open, oldest first, `[{ socket, seatId }]`; `screens`, the announced count, which always
  starts settled.
- `when.sockets`: events in order: `{ open: { socket, seatId } }`, `{ close: { socket } }`,
  `{ entitle: { seatId, entitled } }` (the session recomputed a seat's entitlement, at
  completion or on a re-read), and `{ settle: {} }` (the settle passed with no change since
  the last event).
- `then.steps`: per event, `{ notices, closes }`. `notices` is every room-wide notice the
  event causes: `[]` or one `{ type: "screens", count }`. `closes` is the sockets the session
  closes because of it, each `{ socket, code }`: a seat's oldest, with `4001`, when a fourth
  opens, else `[]`.
- `then.screens` is the announced `board.screens` after the last event. The step's
  `seatConnected` is `screens > 0`, so it needs no field of its own.

The rule: the live count is of entitled seats holding a socket. When it rises above the
announced count, the new count is announced at once. When it falls below, nothing goes out
until a `settle`, which announces the count as it then is; if it has come back by then, the
settle says nothing. The settle's length is the session's and is not in the cases. A seat's
socket never causes `playerConnected` or `playerDisconnected`, which is why `notices` lists
everything the event sends and holds only `screens`.

### The code reader

`when.code` is a typed or scanned string, exactly as received; `then` is `{ code }`, the
canonical six characters, or `{ invalid: true }`. The cases cover the alphabet's exclusions,
length, the `/tv/{code}` link, grouping and padding, and three INV-1 traps: a long s (U+017F),
which Unicode casing would turn into `S`, a fullwidth letter, and a no-break space.

### What `seat.json` does not pin, and why

- **The REST writes.** Pairing, polling and its token replacement, redemption, the seat cap
  under its lock, and revocation are the API's, with a database behind them; its tests pin
  them against PROTOCOL.md section 12b.
- **Rate limits and timers.** The 45 s liveness timeout, the expiry timer, the 30 s re-read,
  the settle's length, the 2 h idle grace and its `1013` refusal, the handshake and
  failed-authentication limits and the REST limits need a clock. The session's and the API's
  tests pin them.
- **How a revocation reaches the session.** The membership-changed signal is a hint and the
  re-read is the guarantee; either way, what it finds is what the gate's `revoked` standing
  stands for.

## The screen options step (`screen-options.json`)

```
stepScreenOptions(prev, command, ctx) -> { next, notice } | { drop: true }
```

- `prev`: the room's two flags, `{ openClues, joinCode }` (PROTOCOL.md section 9b). A room
  starts with both `false`.
- `command`: the `setScreenOptions` frame as parsed JSON, not pre-validated: the step owns
  every field rule, so a malformed flag is a case here.
- `ctx`, as data:
  - `status`: the game's status, `ongoing`, `completed` or `abandoned`.
  - `sender`: `{ kind: "member", userId }` or `{ kind: "seat" }`. A member's role is not
    here because every role may send it.
  - `inviteCode`: the room's invite code, read by the session from the game. Every case uses
    `QX7RM2KD`.
- The result: `{ next, notice }` on an accepted command, where `next` is the two flags and
  `notice` the `screenOptions` frame every connection receives, or `{ drop: true }`. The notice
  is `next` plus `type`, and plus `inviteCode` exactly when `next.joinCode` is `true`.
  `board.screenOptions` is the notice less `type`.

The case shape is `playback.json`'s with `options` in place of `playback`: `given.options`,
`when` a list of `{ ctx, command }` in mailbox order, `then.steps` one result per command and
`then.options` the flags after the last. A reader folds them the same way and deep-equals every
step and the final flags, so a step that lets an unknown field into the state, or the code onto
a notice whose join code is off, fails.

Each drop case is one field, status or sender away from an accepted command. The step checks
status, then shape, then sender, and a drop carries no reason.

### What `screen-options.json` does not pin, and why

- **The rate limit.** At most 10 a second per socket, a gate in front of the step with a
  clock, as playback's limits are. The session's tests pin it.
- **The snapshot outside the solve.** `board.screenOptions` reads both `false` and no code
  while the game is not ongoing, whatever the actor holds. That is the session's view of the
  state, not the step, and its tests pin it.
- **What a screen shows.** Open clues, the board's place beside them, the QR in the roll: the
  web TV's, tested where it renders.

## INV-6

Nothing here carries a letter or a solution: user ids, revs, row indices, row kinds,
fingerprints, two states, four vias and nonces. A shown word is a clue's direction and number,
and the step's `words` are clue numbers. `seat.json` adds seat ids, token hashes,
timestamps, error codes, counts and pairing codes; its frames carry a single sample letter
`A`, a value typed into a cell, never a solution. `screen-options.json` carries two booleans, user
ids and a sample invite code.

## Layout

```
vectors/
  party/
    README.md       this file
    playback.json   stepPlayback: playback, command and sender to the next state and notice
    follow.json     follow: a device's fold over touches, notices and cues to its effects
    seat.json       the screen seat: gate, handshake, screens, reads, code reader
    screen-options.json  stepScreenOptions: the TV's two flags, command and sender to the next
```

All four files are bare arrays of cases, UTF-8, prettier-formatted, in the house case shape
(`name`, `intent`, `given`, `when`, `then`). A `playback.json` name cites PROTOCOL.md section
9a; a `follow.json` name starts `follow: `; a `seat.json` name starts `§12b <group>: `; a `screen-options.json` name starts `§9b: `.
