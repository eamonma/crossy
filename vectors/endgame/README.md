---
status: normative
---

# Endgame vectors

Status: `play-log.json` pins `playLog`, the projection behind `GET /games/{id}/keystrokes`
(ROADMAP Phase 18, Wave 18.1). It lands data-only, ahead of `packages/endgame`; the
package's reader (`packages/endgame/src/play-log.test.ts`) adopts it. Vectors are written
before implementations (CLAUDE.md, PROTOCOL.md section 13).

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any
implementation. The law for every term below is `design/post-game/ENDGAME.md` section 4;
the wire is its section 7.1. The vectors agree with that document. One rule is pinned
here ahead of its text: the clock never steps back (below).

One implementation reads this family: `@crossy/endgame`, which only the API imports. No
device derives a play log, so there is no Swift or Kotlin reader. The family exists to
keep the package, the route and the prose in agreement about meaning.

## The projection

```
playLog(events, solution, words) -> { durationSeconds, events, rows }
```

- `given.events`: the `solve-trace.json` event shape, `{ seq, cell, userId, value, at }`,
  ordered by `seq` ascending. `value` is an uppercase ASCII token matching
  `^[A-Z0-9]{1,10}$`, or `null` for an erasure. `at` is epoch milliseconds, passed as data
  (INV-9). Each is one **keystroke**.
- `given.solution`: `[cell, expected]` pairs, the engine's `Solution` as data. Block
  cells are absent.
- `given.words`: the clue list as data, each `{ number, direction, cells }`, `cells` in
  word order. The order of the list carries no meaning.

### The solve clock

A keystroke's time is its active time minus the first keystroke's active time. Active
time is the engine's `collapseIdle` over the keystrokes (DESIGN.md D29): every gap of
`SITTING_GAP_MS` or more between consecutive keystrokes collapses to zero, `>=` at the
threshold. The first keystroke is at 0 whatever it was: a correct letter, a wrong letter
or an erasure of an empty square. `atSeconds` is `ms / 1000`, exact division, never
rounded.

**The clock never steps back.** Times are non-decreasing in `seq` order. A keystroke
whose active time is earlier than the time of the keystroke before it (clock skew: a
later `seq` carrying an earlier `at`) takes that keystroke's time, a running maximum. A
device lands keystrokes in array order as its clock passes each time, so a time that
stepped back would land late or out of order. Only the skewed keystroke moves; the
engine's active axis is untouched, and later keystrokes keep their own times. Equal
times are allowed and keep `seq` order. A keystroke with an `at` before the first
keystroke's is at 0, so no time is negative.

`durationSeconds`, the solve length, is the last keystroke's time under that rule, which
is also the largest. It is 0 for an empty log and for a single keystroke: the 1 second
floor of ENDGAME.md section 4 belongs to a consumer that divides by the length.

This is not the analysis bundle's zero, which is the first correct letter
(`vectors/analysis/`). The two families are separate clocks on purpose.

### `then.events`

Every keystroke, in `seq` order, as `{ cell, userId, value, atSeconds, correct, first }`.
An event's index in the array is its identity; `seq` does not travel.

- `value` is what was typed, verbatim, or `null`.
- `correct`: the keystroke has a letter and `matches(solution[cell], value)` holds
  (`packages/engine/src/comparator.ts`): ASCII-case-insensitive (INV-1), and a rebus
  square accepts its first character (D12). The vectors never invent equality.
- `first`: the keystroke is its square's entry in `solveTrace` (scheme 1,
  `FIRST-CORRECT.md`), the **placement**. At most one per square. Its `userId` is the
  square's owner.

### `then.rows`

One row per keystroke that finished at least one word, as `{ event, clues }`, ascending
by `event`.

- A square's **standing letter** is its latest keystroke so far, unless that was an
  erasure. A word is **complete** when every one of its squares has a correct standing
  letter.
- A word is **finished** at the first keystroke at which it is complete. A word broken
  later and restored is not finished twice, so a word has at most one row; in a completed
  game every word has exactly one.
- `event` is the finishing keystroke's index in `then.events`. `clues` are the words it
  finished, each `{ number, direction }`, across before down.
- The finishing keystroke need not be a placement, and a row names nobody.

## Not pinned

- `given.events` out of `seq` order. The engine's reducers sort defensively and the
  package inherits that; the real query is ordered.
- Anything with a threshold to tune. Those belong to `picks.json` (Wave 18.4), where each
  case carries its own numbers.

## INV-6

`given.solution` may hold the answer grid because the vectors tree is repo-and-server-only
and never ships to a client, as `vectors/analysis/README.md` notes for its own fixtures.
The output is the one payload that carries typed letters, and every `value` in it is a
`given.events` value: something a member typed. The solution reaches the output only as
the two booleans. The rebus case shows it: the solution holds `STAR`, and `STAR` is in
`then` only because a keystroke typed it.

## Layout

```
vectors/
  endgame/
    play-log.json   the solve clock, correct and first, and the word rows
```

One JSON file per projection, a bare array of cases, UTF-8, prettier-formatted, in the
house case shape (`name`, `intent`, `given`, `then`). A reader deep-equals `playLog`'s
whole result against `then`: every case lists all three fields in full. Each case is
small enough to check by hand, and its `intent` says what it pins.

`picks.json`, `sentences.json` and `sentence-keys.json` join this family in later waves
(ENDGAME.md section 8).

## Why a separate family, not under `v1/`

`vectors/v1/` is a closed registry whose runner throws on an unrecognized family, and its
families are run by three ports. This one has a single reader, so it sits at the top
level with `vectors/analysis/` and `vectors/first-correct/`.
