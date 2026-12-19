---
status: normative
---

# Reaction vectors

Status: three files, `count.json`, `record.json` and `replay.json`, each written before the
code it pins (CLAUDE.md, PROTOCOL.md section 13). The law is PROTOCOL.md section 9 (the
`count` on `react`, the recording rules) and section 12 (`reactions` on
`GET /games/{id}/keystrokes`); the reasoning is DESIGN.md D34.

- `count.json` pins `count` on `react` and `reaction`: which counts the session relays,
  which it drops, the exact notice it relays, the count it records, and the count a receiver
  reads. Its send cases are read by `packages/protocol`'s `reactionRelay`, which the
  session runs; its receive cases by every decoder, `packages/protocol` for the web, then
  iOS and Android.
- `record.json` pins the session's shaping of a game's reaction log: the window, the
  playback exclusion, coalescing and the caps. Its one reader is the session.
- `replay.json` pins the projection of a game's records onto the replay's clock, the
  `reactions` of the keystrokes body. Its one reader is `@crossy/endgame`, which only the
  API imports. No device derives it.

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never
glob it and need no skip-list entry.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any implementation.

Every `then` here is exact: an expected object is deep-equal to the result, so a key absent
from it must be absent from the result. This differs from the v1 assertion rule on purpose:
`count.json` pins that a one-sticker notice has no `count` key at all.

## The count (`count.json`)

Two kinds of case, told apart by `kind`.

**`send`**: a `react` arrives from a member and passes every other rule of section 9 (a
valid emoji, a valid square, under the rate limit).

- `given.userId`: the sender.
- `given.react`: the frame as decoded, `{ type: "react", emoji, cell }` plus `count` when
  the frame carried one. Every `count` here is an integer: a `count` that is not an integer
  is a malformed frame, the codec's concern, pinned by the codec's tests.
- `then.relayed`: whether the session relays it.
- `then.notice`: when relayed, the exact `reaction` frame every other connection receives.
  `count` is present only when above 1.
- `then.recordedCount`: when relayed, the `count` it contributes to the reaction log (1 when
  absent).

**`receive`**: a decoded `reaction` notice reaches a device.

- `given.notice`: the frame.
- `then.count`: how many stickers the device reads it as. Absent is 1.

## The record (`record.json`)

```
recorder(limits, recorded) -> { react(reaction, room), take(now | "all") -> records }
```

A case runs `steps` in order against one recorder and checks each `take`.

- `given.limits`: `{ gameRows, personRows }`, the caps. **Absent means the shipped caps**,
  2,000 and 300. A case that tests a cap carries small ones so its steps stay short.
- `given.recorded`: `{ rows, byUser }`, the counts the session read from the table when it
  hydrated the game: how many records the game already holds, and how many each user holds.
  Absent means none.
- A `react` step: `{ react: { userId, emoji, cell, count, afterSeq, at }, room: { status,
completedAt, playing } }`. `count` is the relayed count (1 to 20); `afterSeq` is the last
  `seq` the game had applied when the session relayed it; `at` is the server clock in epoch
  milliseconds, as data (INV-9). `room.status` is `ongoing`, `completed` or `abandoned`;
  `room.completedAt` is the completion time in epoch milliseconds, `null` unless completed;
  `room.playing` is whether `board.playback.state` is `playing`.
- A `take` step: `{ take: now, records }` takes every record whose second has passed at
  `now` (`at + 1000 <= now`), or `{ take: "all", records }` takes every record still open
  (the drain, on passivation or shutdown). `records` is the exact list taken, each
  `{ userId, emoji, cell, count, afterSeq, at }`, in the order the records opened. A taken
  record is written and gone: no later reaction joins it.

The rules, from PROTOCOL.md section 9:

1. **The window.** A reaction is recorded when `status` is `ongoing`, or when it is
   `completed` and `at < completedAt + 600000`. Never when `abandoned`, and never when
   `playing`. The role of the sender is not an input: spectators are recorded like everyone.
2. **Coalescing.** A recorded reaction joins the open record with the same `userId`,
   `emoji`, `cell` and `afterSeq` whose `at` is less than 1,000 ms before its own, adding its
   `count`. Otherwise it opens a new record at its own `at` and `count`. The second starts at
   the first reaction, not on a wall-clock grid.
3. **Caps.** Opening a record needs the game's records (the hydrated `rows` plus those this
   recorder opened) below `gameRows`, and the sender's (their hydrated count plus those
   opened) below `personRows`. A reaction that would open one past a cap is not recorded.
   Joining an open record opens none, so it is never capped.

Not pinned: how the session schedules its writes, what it does when a write fails (it drops
the batch), and its buffer bound. Those are the session's to test.

## The replay (`replay.json`)

```
replayReactions(events, records) -> reactions
```

- `given.events`: the game's keystrokes, the `play-log.json` event shape
  `{ seq, cell, userId, value, at }`, in `seq` order, `at` in epoch milliseconds.
- `given.records`: the game's reaction records as stored, each
  `{ id, afterSeq, at, userId, emoji, cell, count }`, in any order. `id` is the table's
  identity, used only to break a tie.
- `then`: the exact list, each `{ afterEvent, atSeconds, userId, emoji, cell, count }`, in
  playing order.

The solve clock is `play-log.json`'s: the engine's `collapseIdle` (D29), zero on the first
keystroke, a running maximum so it never steps back. `events[k].atSeconds` below is that
clock's value for keystroke `k`.

- `afterEvent` is the index of the last keystroke whose `seq` is at most the record's
  `afterSeq`, or `-1` when there is none. A record's `afterSeq` may name a `seq` that is not
  a keystroke (a check, a vote event); it still falls after the keystroke before it.
- `afterEvent` of `-1`: `atSeconds` is 0.
- Between keystroke `k` and `k + 1`: when the gap between their raw `at` is
  `SITTING_GAP_MS` (1,800,000) or more, the gap is a seam and `atSeconds` is
  `events[k].atSeconds`. Otherwise `atSeconds` is `events[k].atSeconds` plus the record's
  offset from keystroke `k`'s raw `at`, at least 0, and at most `events[k + 1].atSeconds`.
- After the last keystroke, the **curtain call**: the records with `afterEvent` the last
  index, in `at` order (then `id`). Each one's silence is the time from the one before it,
  the first's from the last keystroke's raw `at`; a silence is kept up to 2,000 ms and
  shortened to 2,000 ms past that, never below 0. `atSeconds` is `durationSeconds` plus the
  sum of the silences so far.
- Arithmetic is in whole milliseconds, divided once by 1000, as on the play log.
- Playing order: `afterEvent`, then `atSeconds`, then the record's `at`, then `id`.
- `count`, `userId`, `emoji` and `cell` pass through as stored.

What is not here: how a device plays them (PROTOCOL.md section 9's render guidance), and
the route's cache. `log-rows.json` never reads `reactions`: reactions are not rows.

## INV-6

No case holds a letter beyond the keystrokes' own `value`s, which `replay.json` needs for
the event shape and never echoes. A reaction is a user id, an emoji, a square, a count and
a time.

## Layout

```
vectors/
  reactions/
    count.json     the count on react and reaction: send and receive
    record.json    the session's shaping: window, playback, coalescing, caps
    replay.json    the projection onto the replay's clock, the curtain call
```
