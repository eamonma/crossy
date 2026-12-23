---
status: normative
---

# Slop vectors

What people see while a puzzle is being made, which lines may be shown before it is solved, and
whether a finished board is as hard as it was asked to be. The law is PROTOCOL.md section 12e; the
reasons are in `design/slop/ARCHITECTURE.md`. Each file was written before the code it pins
(CLAUDE.md).

| File         | Pins                                                                                    | Readers                                                        |
| ------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `wait.json`  | what each person is sent at each stage, who is there, what the link does, what is drawn | the API (`ask`, `people`, `join`, `link`), each app (`screen`) |
| `words.json` | what may be typed, and which answers a line gives away                                  | the API (`asked`), the maker (`gives`, `passes`)               |
| `level.json` | a measured board against each level                                                     | the maker                                                      |

`packages/protocol/src/slop/` implements all three, and its tests run every case. A Swift or Kotlin
port needs `wait.json`'s `screen` and nothing else, and reads the file by path.

The family sits at the top level, not under `vectors/v1/`, so the closed v1 runners never glob it and
need no skip-list entry. A reader fails on a file in this folder that it does not know.

Every `then` is exact: a key it lists must match, and a key absent from it is null, false, 0 or an
empty list. A key absent from a `given` is the same, except where a shape below says otherwise. Every
time is ISO 8601 and is compared as a time, never as text.

No case in `wait.json` or `level.json` holds a letter or a clue (INV-6). The answers in `words.json`
were made up for it and are in no puzzle.

## `wait.json`

**`ask`.** What one reader may know of an ask. `given`:

- `yours`: the reader is the person who asked. `landed`: the puzzle has become a game.
- `ask`, as the API wrote it down: `words`; `wordsPrivate`, what the person who asked has chosen, null
  while they have not; `ended`, `landed`, `stopped` or `failed`; `ahead`, how many asks are before it.
  Every case is a 9 by 9.
- `making`, as the maker wrote it down, absent until the maker takes the ask up: `state`; `checked`,
  the words have been read and passed; `namesSomeone`; `title`, `idea` and `turned`; `tries`, the
  patterns tried so far; `mask`, the one settled; `failed`, why it failed.

The rules, in this order:

1. **The words.** The person who asked always reads them. Anyone else reads them once they are
   `checked`, were not refused, and are not kept. They are kept when the person who asked chose that,
   or has not chosen and the words name someone.
2. **The end.** `stopped` comes before anything the maker says. A failure is `failed` with `why`,
   whichever of the two wrote it down first. A refusal is `refused` to the person who asked and
   `failed`, `unfinished` to everyone else. Nothing that was made is shown after any of them.
3. **The state** is `queued` until the maker takes the ask up, then the maker's. `done` with no game
   yet is `checks`. With a game it is `ready`.
4. **What was made** is shown only once the words are `checked`. `turned` is not shown to anyone else
   when the words are kept. A pattern with any character but `#` and `.`, or of the wrong size, is no
   pattern. `tries` are the last eight, in order, and only until a pattern is settled.

**`people`.** `given.people` in any order, `then` in the order they came, ties by id in ASCII byte
order. `here`: they last asked for the waiting room at most ten seconds ago, or are `reader`. `start`:
the square they picked, if they picked it on this ask's pattern (`askId`), that pattern is showing
(`mask`), and the square is on it and not black. `joinedAt` and `seenAt` absent are `now`, `askId`
absent is `a1`.

**`join`.** What pressing the link does. `game` is absent until there is one. The first that fits:

1. There is a game. `barred`, the host removed them: `denied`. `seated`: `game`. Solved or closed:
   `over`, and no seat is made (INV-6). Otherwise `game`, with a seat.
2. The account that asked is gone (`closedAt`): `over`, `neverMade`.
3. The latest ask ended an hour ago or more (`endedAt`, null while one runs) and they are not already
   `waiting`: `over`, `neverMade`.
4. `wait`.

**`link`.** What the link's page is sent for anybody who holds it. `state` follows `join` for a
stranger. The words and the title are what `ask` gives someone who did not ask. Names are first names
(`vectors/crews/names.json`, `first`). `given.people` are the display names of whoever is waiting,
then of whoever has a seat. `closed` names nobody but the person who asked, and `neverMade` nobody.

**`screen`.** What to draw for an answer, from its `ask`, its `gameId`, and `yours`. `then.stage` is
what stands in the middle: a settled pattern, else the patterns tried, else the words, else `note` when
the words are kept, else `asking`. So no board shows before there is a pattern. `then.line` is what is
being done or how it ended. `then.may` is what this person can press, in no order: `start`, pick a
square; `stop`; `again`, other words or the same ones in this room; `keepWords`, `showWords`.
`then.open` is the game to go to, and then nothing can be pressed.

## `words.json`

**`asked`.** `given` is what was typed. `then` is `words`, the one form it is kept in, or `no`. Composed
(NFC). Space, tab and line breaks: gone at the ends, one space inside. Casing is left alone. Then
`characters` for a control character or one that turns text round (the ranges of
`packages/protocol/src/display-name.ts`), `short` under 3 characters that can be seen, `long` over 140.
Characters are code points.

**`gives`.** Which of `given.answers`, in squares' letters, `given.line` gives away. Accents come off
and casing is ASCII (INV-1). An apostrophe does not end a word; anything else but a letter or a digit
does. An answer is given by a word, or by words side by side, that spell it, its singular or its plural
(S, ES, Y to IES). One of five letters or more is also given by a longer word that holds it.

**`passes`.** Whether a line may be shown beside a puzzle with those answers. A `title`, an `idea` and a
`turned` line give none, are not empty, hold no control character, and are at most 60, 200 and 200 code
points. The `words` may give one. When the words are kept because they name someone, the names in them
are given with the answers.

## `level.json`

A bare array. Every board here is one of ours, or one of ours with its measures changed.

- `given.mask` is the pattern. `across` and `down` have a character for each clue in number order: `o`,
  a small model had it at once from the clue and its length; `l`, only with half its letters; `x`, not
  even then, which is a hard clue.
- `given.names` are the answers that are names a good many solvers would not know. The name of a
  country, or of anything else nearly everybody knows, is not one.
- `measured` is what the board comes to. `joined` is the most hard clues that hang together through
  squares they share. `fewestWaysIn` is how many clues came at once in the part of the board with
  fewest: a 9 by 9 has four parts and a 15 by 15 nine, and a clue is in the part that holds its middle
  square (the later of two).
- `then` lists, for each level, what keeps the board from it. An empty list takes the board.

`measured` changes only if the measure does. `then` also follows the numbers in
`packages/protocol/src/slop/levels.ts`, and a change to those is a change here, in the same pull
request. Three things no change of numbers may undo: every part of the board has a way in, two names
never cross, and the first case is Hard and not Easy or Medium.
