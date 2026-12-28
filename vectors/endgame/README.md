---
status: normative
---

# Endgame vectors

Status: six files and the `picks/`, `titles/` and `personalities/` folders, each written before the code it pins
(CLAUDE.md, PROTOCOL.md section 13).

- `play-log.json` pins `playLog`, the projection behind `GET /games/{id}/keystrokes`
  (ROADMAP Phase 18, Wave 18.1). Its reader is `packages/endgame/src/play-log.test.ts`.
- `opening-finish.json`, `sentences.json` and `sentence-keys.json` pin the first cut of
  `GET /games/{id}/picks` (Wave 18.2): the two picks that fill in every game, the
  sentences every kind of pick yields, and the keys those sentences may use. Their
  readers are `packages/endgame/src/opening-finish.test.ts` and
  `packages/endgame/src/sentences.test.ts`. `sentence-keys.json` is also read by
  `packages/copy/src/sentenceKeys.test.ts`, which holds the copy catalog to it.
- `picks/` pins the picker and `picksBody`, the stored read. `picks/v3/` pins
  `pickMoments`, version 3, the running picker: two tiers, its kinds, the budget, spacing
  and the caps. `picks/v2/` is frozen: it pins `pickMomentsV2` (version 1 from Wave 18.4;
  version 2 moved the opening to the first letter), whose candidates version 3 reads. Its
  reader is `packages/endgame/src/pick-moments.test.ts`.
- `titles/` pins the titles (`design/post-game/ENDGAME.md` section 5.9): the catalogue of
  kinds and their floors, the bars set from real solves, each kind's rule, the selection, whole
  rooms, and the name and the line each title is said with, keys and typed values.
  `titles/keys.json` is the contract with every device's copy catalog, as `sentence-keys.json`
  is for the picks, and `packages/copy/src/titleKeys.test.ts` reads it. Its reader is
  `packages/endgame/src/titles.test.ts`.
- `personalities/` pins the personalities (`design/post-game/PERSONALITIES.md`), what each person
  who placed a square was like over the game. Its readers are
  `packages/endgame/src/personalities.test.ts` and `packages/copy/src/personalityKeys.test.ts`.
  A device reads `keys.json`, `lines.json`, `names.json` and `tonight.json`: iOS in
  `apps/ios/Tests/CrossyUITests/Personalities/PersonalityVectorTests.swift`, Android in
  `PersonalityVectorTests` (`:store`) and `PersonalityCopyTests` (`:ui`).
- `log-rows.json` pins `logRows`, the order of the play's log on a device: its rows and
  their fingerprint, built from the two route bodies alone. It is written ahead of its
  readers, the web's `logRows`, iOS's `EndgameRows` and Android's `LogRows`.

Precedence when sources disagree: these vectors, then PROTOCOL.md, then any
implementation. The law for every term below is `design/post-game/ENDGAME.md` section 4;
the wire is its section 7, the sentences its section 6, the stored pick its section 8.
The vectors agree with that document.

One implementation reads the three projections: `@crossy/endgame`, which only the API
imports. No device derives a play log, picks a moment or chooses a sentence, so those
files have no Swift or Kotlin reader. Two files are the exception. `sentence-keys.json`
is the contract with every device's copy catalog, and the catalog's test reads it.
`log-rows.json` is read by all three device codebases: ordering what the server sent is
not deriving meaning, and every device must order it alike. The family exists to keep
the package, the routes, the catalog, the devices and the prose in agreement about
meaning.

## The play log (`play-log.json`)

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
  `FIRST-CORRECT.md`), the **placement**. For a rebus that is its first whole answer. At most one per square. Its `userId` is the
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

## The opening and the finish (`opening-finish.json`)

```
openingAndFinish(log, words, numbers) -> picks      // structured, in order
```

The two picks that fill in every completed game (ENDGAME.md section 5.2). They are
untuned facts: no baseline, no threshold, nothing chosen between candidates. They are
the whole of the picks route until Wave 18.4, whose `picks.json` pins the choosing rules
and whose `pickMoments` places these two around the picks it chooses.

- `given.log`: a play log, exactly `playLog`'s result (a `then` of `play-log.json`).
- `given.words`: the clue list, as for `playLog`.
- `given.numbers`: the picker's numbers this function reads, which is one:
  `leadSeconds`, the LEAD of ENDGAME.md section 5.7. **Every case carries its own.** The
  shipped value is a constant in the package and reaches the function as an argument,
  so a retune touches no vector.
- `then`: the picks, in time order, a tie in slot order (the opening before the finish).

Every pick has `slot`, `kind`, `atSeconds`, `fromSeconds`, `playFromSeconds` and `cells`,
then its kind's facts (ENDGAME.md section 8). Both of these are instants, so
`fromSeconds` equals `atSeconds`, and each has one square.

**A square's word** is the across word through it, or the down word when no across word
crosses it.

**The opening** (`slot: "opening"`, `kind: "first-letter"`) is the first letter: the
first event whose `value` is not null, right or wrong (ENDGAME.md ruling 25).

- `userId` is that keystroke's author, `cells` its square, `clue` the square's word.
  Nothing else: no `correct`, and no first word.
- An erasure writes no letter. An erasure of an empty square before the first letter is
  the clock's zero and not the opening, so the opening's lead-in need not clamp at zero.
- A wrong first letter is the opening, and its author is named though someone else may
  own the square. The sentence says nothing of whether the letter was right, so it is not
  a sentence about a wrong letter.
- No check or vote can come before it, since a check needs a full grid, so nothing here
  pins one.

Until version 2 the opening was the first placement, kind `first-square`, with
`firstWord`, the first word row, as a second fact. Rooms stored by version 1 keep it; this
file no longer pins how it is made, and `sentences.json` pins how it reads.

**The finish** (`slot: "finish"`, `kind: "last-square"`) is the last keystroke.

- `userId` is its author, who need not be the square's owner; `cells` is its square and
  `clue` the square's word.
- `finished` is the clues of the row whose `event` is the last keystroke, across before
  down: two, one, or none when the keystroke restored a square whose words were all
  finished earlier.

**The lead-in.** `playFromSeconds` is `atSeconds` minus `leadSeconds`, then clamped over
the picks in order: no earlier than the previous pick's `atSeconds`, no earlier than 0,
no later than `atSeconds` (ENDGAME.md section 5.4). The arithmetic is in whole
milliseconds, divided once, so 6.4 less 2.5 is 3.9 and not a float's residue. The clamp
runs over the final list, so in Wave 18.4 a middle pick between these two moves the
finish's clamp and not its rule.

**Where a pick does not fill.** The route serves completed games only, where both picks
fill. The function is total over any log, and the cases pin what it does elsewhere:

- No letter (an empty log, a log of erasures only): no opening. A log where nothing was
  ever correct still has its opening, the first wrong letter.
- A last keystroke that is not a correct letter: no finish. It placed no square.
- A square in no word: the pick whose square it is is not generated, the rule of
  ENDGAME.md section 5.2 for any candidate that needs a square's word. The opening does
  not move to a later letter.

## Sentences (`sentences.json`)

```
sentences(pick, windowSeconds) -> [{ key, args }]
```

A stored pick in, its sentences out, in order (ENDGAME.md section 6.4). Every kind of
ENDGAME.md section 8's table has a case, every key of `sentence-keys.json` appears at
least once, and wherever a pick's facts choose between sentences both forms have a case.

- `given.pick`: one structured pick, the common fields and its kind's facts.
- `given.windowSeconds`: the consequence window the picks were chosen with (the WINDOW of
  ENDGAME.md section 5.7). It is stored beside a room's picks, not inside each one, and a
  sentence that states a window carries it as a `duration`. A sentence that states none
  ignores it.
- `then`: the sentences. `key` is a key of `sentence-keys.json`; `args` maps each of the
  key's argument names to one typed value.
- `short`: from version 3, the pick's one-line short form, `shortLine(pick,
windowSeconds)`. A case without it is older than version 3, and its short form is the
  first of `then`. A beat's `then` is its short form alone. Every listed key is emitted at
  least once as a sentence or a short form: `finish.beat` only ever travels as a short
  form.

**A value** is an object with exactly one member, whose name is its type (ENDGAME.md
section 6.2):

| Type       | Value                                                 | Meaning                                            |
| ---------- | ----------------------------------------------------- | -------------------------------------------------- |
| `user`     | `{ "user": "<userId>" }`                              | a person                                           |
| `clue`     | `{ "clue": { "number": 17, "direction": "across" } }` | a word                                             |
| `duration` | `{ "duration": 94.4 }`                                | a span in seconds, unrounded                       |
| `time`     | `{ "time": 812.4 }`                                   | a moment on the solve clock, in seconds, unrounded |
| `count`    | `{ "count": 4 }`                                      | a whole number that selects the message's plural   |
| `number`   | `{ "number": 2 }`                                     | a whole number that selects nothing                |

`sentences` applies no threshold and reads no constant. Every choice between two
sentences is a stored fact: `erased`, `followed` being null, `stayedWrong`, `passes`,
`wordsFinished` or `marked` being 0, `ownerId`, `vote` or a wrong letter's `userId`
being null, the electorate's size, `outcome`, the length of `finished`. A floor was applied when the pick was chosen,
and a consequence under it was stored as null. So a stored room reads the same after a
retune.

What the cases settle beyond ENDGAME.md section 6.4's list:

- A span the pick does not store is a difference of its stored times, in whole
  milliseconds: a run's `span` is `atSeconds` minus `fromSeconds`.
- `check.called` carries `fromSeconds` for a check (when its vote opened) and
  `calledSeconds` for a vote. `check.plain` carries `atSeconds`.
- A check that marked no square yields no `check.marked`, as a run that finished no word
  yields no `run.finished`.
- An electorate of one takes `check.plain`, as a check with no vote does.
- Every `written-over` sentence carries the pick's `count`, which is the distinct squares
  written over and not the keystrokes that did it. A go of two keystrokes in one square
  has a `count` of 1, and its second sentence reads "It", not "They".
- Both openings, `first-letter` and version 1's stored `first-square`, yield
  `opening.square` alone. A stored `firstWord` is read by no sentence.

**The typist.** A sentence about a wrong letter never names who typed it (ENDGAME.md
section 6.1). A `wrong-letter` case carries a top-level `typist`: the id of the person
who typed the wrong letter, which the case knows and the pick does not hold. The reader
asserts that id is nowhere in `given.pick` and is no value in `then`.

A wrong letter's `userId` is who replaced or erased it, when that is someone other than
the typist. When the typist fixed their own letter, naming the fixer would name the
typist, so `userId` is null and the second sentence takes its nameless form
(`wrongLetter.replacedPlain`, `erasedPlain`, `passedReplacedPlain`,
`passedErasedPlain`): the pick then has no user value at all. `sentences` takes the
nameless form exactly when `userId` is null.

## Sentence keys (`sentence-keys.json`)

The contract between the picker and every copy catalog (ENDGAME.md sections 6.3 and
6.5). One object:

- `prefix`: `endgame.pick`. A key's catalog entry is `<prefix>.<key>`; the wire sends
  `key` alone.
- `valueTypes`: the six types above.
- `keys`: every key the picker may emit, each `{ key, args }`, where `args` maps an
  argument name to its value type. The order of `args` carries no meaning. A key it
  emits no more carries `retired: true` (below).

Two readers hold the two sides to it. The package's test holds `sentences` to emit only
listed keys that are not retired, each with exactly its listed arguments and types. The
catalog's test holds `copy/endgame.yaml` to a message for every listed key, retired or
not, with the same argument names, a `count` or `number` declared `number` and every
other type `string`, and to no message under the prefix that the list lacks; a retired
key's note starts "Retired.". Each device's own test holds its lookup table to every
listed key, retired or not.

A key in use is never renamed or removed. A new sentence is a new key, added here first.

**Retired keys.** A key the picker stops emitting stays listed, with `retired: true`,
until no shipped device reads it. `sentences` never emits it; the catalog and every
device keep it, so a build that still looks it up keeps working and a device's table needs
no change in step with the server. Removing it is a later contract step, taken in this
file, the catalog and every device's table together. One is retired: `opening.word`, the
first word finished, since picker version 2 (ENDGAME.md ruling 25).

The keys are ENDGAME.md section 6.3's. The three sentences of the break between sittings
are `sittingBreak.*` and not `break.*`: a key is an accessor path on every platform,
`break` is a reserved word in Swift and Kotlin, and the catalog's lint refuses it as a
key segment. The pick's `kind` and `slot` are still `break`.

## The log's rows (`log-rows.json`)

```
logRows(keystrokes, picks, says) -> { rows, fingerprint }
```

The rows of the play's log, in order, as every device builds them
(`design/post-game/ENDGAME-SURFACE.md` section 2.1). A position in a finished room is an
index into these rows, so every device must build the same rows from the same server
data, and the fingerprint lets two devices check that they did.

- `given.keystrokes`: the body of `GET /games/{id}/keystrokes`, exactly as sent
  (`{ durationSeconds, events, rows }`, ENDGAME.md section 7.1).
  Its `reactions` (`vectors/reactions/`), when present, are not rows: `logRows` never
  reads them, so the rows and the fingerprint stay put while reactions arrive.
- `given.picks`: the body of `GET /games/{id}/picks`, exactly as sent
  (`{ pickerVersion, picks }`, section 7.2).
- `given.says`: the slots of the picks this build can say, a stand-in for a copy catalog
  that lacks a key or a build that predates a kind. **It never changes `then`.**
- `then.rows`: the row keys, in order. `then.fingerprint`: a string.

**Every pick the server sent has a row**, whatever its slot or kind, however many
sentences it has, and whether or not this build can say it. A pick a build cannot say
plays as a moment with its squares lit and no sentence. So the rows depend on server data
alone, and an old build and a fresh deploy agree on every index. This replaces the rule
that a device built a row only for a pick it could say.

**The order.** One word row for each entry of the keystrokes body's `rows`, at its
finishing keystroke's `atSeconds` (`events[row.event].atSeconds`). One pick row for each
pick, at its `atSeconds` (`pickRowSeconds`), never its `playFromSeconds`. Sorted by time,
stable: at one instant a word row comes before a pick row, word rows keep `rows` order
(which is event order) and pick rows keep the order sent. Then one end row, appended after
the sort, at `durationSeconds`: it is last even when a pick or a word row shares its time.

**The keys.** Each row has a key built only from what the server sent:

| Row  | Key             | From                                                                   |
| ---- | --------------- | ---------------------------------------------------------------------- |
| word | `w:<event>`     | the row's `event`, the finishing keystroke's index in `events`         |
| pick | `p:<slot>:<ms>` | the pick's `slot`, verbatim, and its `atSeconds` in whole milliseconds |
| end  | `e:<ms>`        | `durationSeconds` in whole milliseconds                                |

A word row naming two words is one row with one key. A pick's `kind` is not in its key;
two picks of one response never share a slot and a time. Up to version 2 they never
shared a slot at all; version 3 may send two beats of one slot, never at one time.

**Milliseconds.** `ms = round(seconds * 1000)`, on the IEEE 754 64-bit double the
reader parsed, rounding to nearest. Every time on the wire is whole milliseconds divided
once by 1000 (the solve clock above, and the lead-in's arithmetic), so the product is
within a hair of an integer and a half never occurs. How a tie rounds does not matter;
truncation and the ceiling do: `1.005 * 1000` is `1004.9999999999999` and `2.007 * 1000`
is `2007.0000000000002`. Rounding also absorbs any parser error under half a
millisecond. A reader takes each time as sent and
never sums times: `12.4` is a pick's `atSeconds` as sent, not its `playFromSeconds` plus a
lead. Parse as a 64-bit double, never a 32-bit float. Print `ms` as a decimal integer:
no sign, no leading zeros, no decimal point, no exponent (`9000`, never `9000.0`).

**The fingerprint** is `<n>-<hash>`: `n` is the number of rows, the end row included, in
decimal; `hash` is FNV-1a 32-bit over the UTF-8 bytes of the keys joined by `|`, as 8
lowercase hex digits, zero-padded. FNV-1a starts at the offset basis `0x811c9dc5`
(2166136261) and, for each byte, xors the byte in and then multiplies by the prime
`0x01000193` (16777619) modulo 2^32. The hash is unsigned: a port with signed 32-bit
integers masks or converts before printing. One case works the arithmetic by hand.

**What is not a row's concern.** The rows are the log before any platform's
presentation. The finish taking in the words it reports (ENDGAME-SURFACE.md section 2.1),
which the web and iOS apply and Android does not, removes word rows after this function
and is not pinned here. Neither is what a row draws: its letters, owners, sentence or
lit squares.

## Not pinned

- `given.events` out of `seq` order. The engine's reducers sort defensively and the
  package inherits that; the real query is ordered.
- The shipped numbers. `picks/` pins what the rule does with numbers it is given; the
  shipped table is held to ENDGAME.md section 5.7 by a unit test.
- Wording. A sentence's text is `copy/endgame.yaml`'s.
- How a device formats a value. That is the device's (ENDGAME.md section 6.2).
- A picks body whose `picks` are out of time order, or a pick that is not the contract's
  shape. The route sends picks in time order, and a reader's shape check is its own.

## INV-6

`given.solution` may hold the answer grid because the vectors tree is repo-and-server-only
and never ships to a client, as `vectors/analysis/README.md` notes for its own fixtures.
The play log is the one payload that carries typed letters, and every `value` in it is a
`given.events` value: something a member typed. The solution reaches the output only as
the two booleans. The rebus case shows it: the solution holds `STAR`, and `STAR` is in
`then` only because a keystroke typed it.

Picks hold no letter. A pick is user ids, squares, clues, seconds and whole numbers, and
so is every value of a sentence. `opening-finish.json` takes a play log as its input,
letters included, and no `value` of it appears in any `then`. `log-rows.json` takes the
keystrokes body the same way, and its `then` is keys of indices, slots and times.

## Layout

```
vectors/
  endgame/
    play-log.json         the solve clock, correct and first, and the word rows
    opening-finish.json   the two picks that always fill, from a play log
    sentences.json        a stored pick's sentences, every kind and every key
    sentence-keys.json    the keys with their argument names and value types
    log-rows.json         a device's log rows in order, and their fingerprint
    picks/
      v3/kinds.json       version 3: each kind's trigger, the fixed three, the finish's forms
      v3/choosing.json    version 3: tiers, the budget, spacing, the end zone, the caps
      v2/stall.json       silence and no-placement
      v2/holdout.json     a wrong letter, its passes, its fixer, its switch
      v2/clash.json       written-over and traded, and the runner-up of one kind
      v2/run.json         one person's densest window
      v2/decision.json    checks and votes on the solve clock, and the switch
      v2/break.json       the sitting seam, and a check across it
      v2/choosing.json    standing clear, APART, ordering, time order, the cap
      stored.json         a stored row to the wire: its version, its window, tier and short
    titles/
      kinds.json          the catalogue: each kind's family, story and floor; the shared rules
      bars.json           each kind's bar and rarity ladder, the table each bucket reads
      detect.json         each kind: a room where it fires, one where it just misses
      choose.json         the selection over candidates, with small bars of its own
      titles.json         whole rooms with the shipped bars
      lines.json          stored titles to the wire: every key and its values
      keys.json           the title keys with their argument names and value types
      durations.json      a duration and a time said in prose
      rest-spots.json     where each title's animal stands once the board rests
      marquee.json        the credits row's order, its lead and the count behind +N
    personalities/
      rules.json          the table: each kind's rate and its rule's numbers
      met.json            each kind: a room where someone meets it, one where they just miss
      choose.json         the choice between several, over small tables
      rooms.json          whole rooms of one to twelve, and the awkward ones
      lines.json          each personality to its name and line: every key and its values
      keys.json           the keys with their argument names and value types
      names.json          both sets of names, held apart
```

The three projection files and `log-rows.json` are bare arrays of cases, UTF-8, prettier-formatted, in the
house case shape (`name`, `intent`, `given`, `then`). A reader deep-equals the function's
whole result against `then`. Each case is small enough to check by hand, and its `intent`
says what it pins. `sentence-keys.json` is one object, as
`vectors/analysis/title-labels.json` is.

A `picks/` file is one object, `{ numbers, cases }`, not a bare array: see the picker
below.

## The picker (`picks/`)

```
pickMoments(events, solution, words, checks, votes, numbers) -> picks   // structured, in order
picksBody(stored)                                            -> { pickerVersion, picks }
```

`picks/v2/`: version 1 of ENDGAME.md section 5, eight slots, each taking one candidate
or none, seven picks at most. The law is that section and its rulings 20 to 24; these
files are its mechanics. They are frozen: version 3 reads the same candidates and
chooses differently.

`picks/v3/`: version 3, ENDGAME.md section 5.8 and its rulings 26 to 32. The files have the
same shape, `{ numbers, cases }`, with version 3's numbers added. Their numbers switch every
rule off and make every moment cheap (a budget of one pick a keystroke, a spacing of 1, an
end zone of the last keystroke), so each case turns on only what it is about. Every case
has the fixed three, and every pick its `tier`. A 3 by 4 grid serves every case. One
case's `then` was wrong when first run (the finish's lead-in clamp, again) and the vector
was corrected, not the code.

- `numbers`: the file's numbers, the shape of `PickerNumbers` (`packages/endgame/src/
numbers.ts`): `leadSeconds`, `runInSeconds`, `windowSeconds`, `consequenceMin`, `clear`,
  `apartSeconds`, `maxPicks`, then one object a slot (`stall`, `holdout`, `clash`, `run`,
  `decision`) with that slot's numbers, and `on` for the two slots with a switch. A file
  sets the numbers of the slots it is not about so that nothing fires there.
- `cases[].given.numbers`: optional, only the numbers the case is about, merged over the
  file's, deeply. A retune of the shipped table touches no vector.
- `cases[].given.events`, `solution`, `words`: as in `play-log.json`.
- `cases[].given.checks`: `check_events` rows, `{ seq, userId, at }`.
- `cases[].given.votes`: `check_vote_events` rows, `{ seq, kind, userId, approve, voteSeq,
electorate, outcome, at }`. Keystrokes, checks and vote rows share one `seq`.
- `then`: every pick, in time order, ties in slot order, each the stored pick of
  ENDGAME.md section 8 with its `playFromSeconds`.

Each `then` was written by hand from section 5 before the function existed; the `intent`
of each case walks the arithmetic. One case's `then` was wrong when first run (a lead-in
clamp missed by hand) and the vector was corrected, not the code.

What the files settle beyond section 5's prose:

- A window "after" a keystroke counts keystrokes later in `seq` with a time no later than
  its time plus WINDOW. For a stall and a break the keystroke itself is excluded; a wrong
  letter's words finished count from the replacing keystroke, itself included.
- A pass is later than PASS_AFTER after the wrong letter, strictly: one at exactly
  PASS_AFTER is not a pass.
- APART is strict too: a candidate exactly APART away is the same moment.
- A check's squares are listed ascending. A check with no marked square has no squares.
- The cap repeats until the picks fit, and never drops the opening or the finish, even
  when they alone are over it.

`stored.json` is a bare array of cases: `given.stored` is a `game_picks` row as data
(`{ pickerVersion, windowSeconds, picks }`) and `then` is the picks route's body. Every
pick on the wire carries `tier` and `short`: a row stored before version 3 is full, with
its first sentence as its short form. The
version on the wire is the row's, never the running picker's, and a sentence that states
the window states the row's.

## Titles (`titles/`)

```
titleRoom(inputs)            -> { placers, squares, candidates }   // every moment over its floor
chooseTitles(room, bars)     -> the titles that play, rarest last
titles(inputs, bars)         -> { solo, reveal }                    // structured, stored
titlesBody(titles)           -> { reveal }, each with its name and line
```

ENDGAME.md section 5.9 is the law; these files are its mechanics, version 2.

- `kinds.json` is the catalogue: each kind that can play in the reveal, with its family, its
  story and its floor, the rules every kind shares (the smallest grid, the minimum gap between
  one person's keystrokes, the caps), and the kinds deferred to the hidden achievements.
  `TITLE_KINDS` and `TITLE_RULES` are held to it.
- `bars.json` is the shipped table, with its provenance: each kind's bar, its rate and its
  rarity ladder, and the table each bucket (a room size by a grid size) reads. `TITLE_BARS` is
  held to it.
- `detect.json`: a room per case (`given` as in `picks/`: `grid`, `events`, `solution`, `words`,
  `checks`, `votes`, `members`), the kinds it is about, and `then.candidates`, every candidate
  of those kinds, with `then.qualifies` against the shipped bars. Every reveal kind fires in one
  case and just misses its bar (or its floor) in another. A 5 by 5 grid serves most cases (1, 6,
  7, 8 and 9 Across are its rows, 1 to 5 Down its columns); a headliner needs a 3 by 8, the
  cavalry an 8 by 8, a hinge over its bar a cross of three answers.
- `choose.json`: candidates with ids, the placers, the grid's size and a small bars table; `then`
  is the reveal by id in playing order.
- `titles.json`: whole rooms through `titles` with the shipped bars; each intent lists every
  candidate of every kind.

Every `then` was written by hand from the rules before the code existed. The generator that
wrote the event logs is not kept: the logs are the vector.

`lines.json` is a bare array of cases: `given.titles` is stored titles, and `then` is the
`titles` of the picks route's body: every title a name and a line. Between them its cases say
every key of `keys.json` at least once. `keys.json` is one object, the shape of
`sentence-keys.json`, with `kinds`, each kind's name key and line keys, and the value type
`numeral`.

Two files pin how a device stands the titles after the finish, not which titles play, so every
device reads them, as `log-rows.json` is read: ordering and placing what the server sent is not
deriving meaning. Each is one object, `{ purpose, rule, cases }`, its cases in the house shape.

- `rest-spots.json`: `restSpots(board, titles)`, where each title's porcelain animal stands at
  rest, a black square near its deed or a place on the shelf under the board (ENDGAME.md ruling
  57). Its readers are the web's `endgame/titles/restSpots.test.ts` and the iOS and Android
  ports.
- `marquee.json`: `marqueeOf(reveal)`, the credits row in the room's head, rarest first, its
  lead and the count behind `+N` (ruling 55). Its readers are the web's
  `endgame/titles/marqueeOrder.test.ts` and the iOS and Android ports.

## Personalities (`personalities/`)

```
personalitiesMet(inputs)       -> each person who placed a square, with every kind they meet
choosePersonality(kinds)       -> the rarest of them, by the table
personalities(inputs)          -> one each, in the order of their first squares
personalitiesBody(people)      -> each with its name and line
```

`design/post-game/PERSONALITIES.md` is the law. The inputs are `titles`' own. `met.json` and
`rooms.json` name each case's board (`grid`, `solution`, `words`) in the file's `boards`, since a
few boards serve every case. In `met.json`, `kinds` is what a case is about and `then` lists who
meets one of them; a person outside it does not. Every `then` was written by hand from the rules
before the code existed, and the generator that wrote the logs is not kept. How a stored room's
personalities reach the wire is `picks/stored.json`'s.

`tonight.json` is a device's, `{ purpose, rule, cases }` as `titles/rest-spots.json` is: whether the
reader's own sentence says tonight, from two times on their own wall clock. Its readers are the web's
`endgame/personalities/tonight.test.ts` and the iOS and Android tests named above.

## Why a separate family, not under `v1/`

`vectors/v1/` is a closed registry whose runner throws on an unrecognized family, and its
families are run by three ports. The projections here have a single reader, so the family
sits at the top level with `vectors/analysis/` and `vectors/first-correct/`.
