---
status: descriptive
---

# @crossy/party

Party mode's shared logic: the pure functions over room playback (PROTOCOL.md section 9a) and
the TV's screen options (section 9b),
held to the vectors in `vectors/party/`.

- **`stepPlayback(prev, command, ctx)`**: the one function the session runs on each
  `movePlayback`, in the game's mailbox order. It returns the next playback and the
  `playback` notice for every connection, or `{ drop: true }`. The contract's types live in
  `packages/protocol` (`playback-step.ts`); `vectors/party/playback.json` pins the behavior.
  The command goes in as parsed JSON, because the step owns every field rule.
- **`stepPlaybackWithReason`**: the same step, with a drop carrying a `PlaybackDropReason`
  (one per drop rule of section 9a, the cue rule split by check). For the session's logs;
  the wire and the vectors never carry a reason.
- **`stepScreenOptions(prev, command, ctx)`**: the function the session runs on each
  `setScreenOptions` (section 9b): the TV's two switches, any member's, ongoing games only. It
  returns the next flags and the `screenOptions` notice, which carries the room's invite code
  while the join code is on, or `{ drop: true }`. `stepScreenOptionsWithReason` is its logging
  twin and `screenOptionsBoard` the snapshot's view (both off while the game is not ongoing).
  `vectors/party/screen-options.json` pins the step.
- **`follow(config, state, input)`**: the follower's fold every web client runs against the
  room's playback: touches, notices, snapshots, reached picks, the toggle, the pill, the screen
  count and the two lapses in; the next state and abstract effects out. The types live in
  `packages/protocol` (`follow.ts`); `vectors/party/follow.json` pins the behavior, the same file
  the Swift and Kotlin ports will read. No app imports it yet.

## Purity

`src` imports `@crossy/protocol` and nothing else: no other workspace package, no npm
dependencies, no node builtins. No IO, clock or randomness; who sent a command and the
game's status arrive as data in `ctx`, and the follower's nonces and lapses arrive as inputs.
The `party-is-pure` rule in `.dependency-cruiser.cjs` enforces it, so a violation fails
`pnpm lint`. Test files may import vitest and node
builtins (the vector reader uses `node:fs`).

## Tests

`src/step.test.ts` folds every case of `vectors/party/playback.json` through
`stepPlayback` in order and deep-equals each step and the final playback against the case.
`src/follow.test.ts` does the same for `vectors/party/follow.json` through `follow`: each
step's effects, in order, and the final state. It also pins the file's case count, so a load
that comes back empty fails.
Vectors win any disagreement with this code (CLAUDE.md).
