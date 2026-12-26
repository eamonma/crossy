---
status: normative
verified: 5392b751
---

# Personalities

Companion: `ENDGAME.md` section 5.9 owns the ceremony's titles; `FIRST-CORRECT.md` owns who a
square belongs to; `SITTINGS.md` owns a sitting. `vectors/endgame/personalities/` pins this
document and outranks it. The rules, the choice and the lines are built. No route sends them
and no screen shows them yet.

## What one is

The ceremony answers what happened tonight. A personality answers what a person was like. A
title is a moment that few people get. A personality describes one person's whole game, and
everyone who placed a square has exactly one.

- **After the ceremony, never inside.** On a screen that plays the ceremony, a personality first
  shows once the ceremony is over. It has no animal, no stage and no glaze.
- **"The" is for moments.** A title reads "The sprinter". A personality reads "a wanderer", the
  workhorse included.
- **No scale.** No rule asks who did more, but for the workhorse. Two people in one room can be
  the same thing. A list of people is in the order the pure function returns, each person's
  first square, never by a number.
- **Everyone can read everyone's**, so every name and line has to be good to be seen under.

## What a rule reads

The inputs are the ceremony's (`TitleInputs`), read once, with nothing added. `T` is the number of
squares placed, which is every open square of the grid, and squares are counted from 0 in the
order they were placed (by `seq`).

- **A person's squares** are the ones they placed: the first whole right answer in the square, as
  `FIRST-CORRECT.md` has it. A square somebody typed over later stays with whoever placed it.
- **A rebus** belongs to whoever entered the whole answer, or to the first accepted entry when
  nobody did. One entry is one letter typed, however long.
- **Pencil is ink.** The log a rule reads does not say which letters were pencilled. A wrong
  letter in pencil is a wrong letter, and going over pencil in ink is typing twice.
- **A check** types no letter, so it changes nobody's personality. Crossy has no way to reveal a
  square. If one is ever added, a revealed square is nobody's and no rule counts it.
- **Joining late or leaving** changes nothing about the rules. A person is read on the squares they
  placed, against the whole solve. Someone who left keeps their personality, as their squares
  keep their colour.
- **Times** are never read. A rule reads order, place and count, so a break or a slow hour is
  nobody's.

A rule holds a person's own numbers against fixed ones. The grid's state is part of that: how much
was done when a square went in, or who had started an answer. The workhorse alone sets two
people's counts side by side.

## The rules

`enough` is 8 squares. A share is exact arithmetic on whole numbers, and "or more" includes the
bar. A quarter is `TITLES.md`'s: the grid split at row `ceil(rows / 2)` and column
`ceil(cols / 2)`.

| Kind           | Name           | Who                                                                                                                                                                |
| -------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `steady-hand`  | a steady hand  | enough squares, and every letter they typed was right                                                                                                              |
| `regular`      | a regular      | in a game of two sittings or more, typed in every one, when someone else who placed a square did not                                                               |
| `cameo`        | a cameo        | 1 to 3 squares, by someone who missed a sitting or in a game of one sitting; one of their squares is in an answer                                                  |
| `metronome`    | a metronome    | a grid of 50 squares or more, and in each tenth of the solve at least a twentieth of their squares, half an even share: placement `i` is in tenth `floor(10i / T)` |
| `homebody`     | a homebody     | enough squares, three fifths or more in one quarter                                                                                                                |
| `workhorse`    | a workhorse    | three placers or more, enough squares, nobody placed more, and somebody placed fewer; a tie names everyone in it                                                   |
| `late-bloomer` | a late bloomer | enough squares, half or more placed with two thirds of the grid already done (`3i >= 2T`)                                                                          |
| `early-bird`   | an early bird  | enough squares, half or more placed with less than a third of the grid done (`3i < T`)                                                                             |
| `opening-act`  | an opening act | placed the first square of 3 answers or more whose last was someone else's, and of a third as many answers as they have squares                                    |
| `wanderer`     | a wanderer     | enough squares, some in every quarter and no more than a third of them in any one                                                                                  |
| `meddler`      | a meddler      | the opening act's rule the other way round: the last square, where the first was someone else's                                                                    |
| `top-billing`  | a headliner    | more than half the squares of 2 long answers or more; long is the ceremony's: 7 or more, among the grid's six longest                                              |
| `scribbler`    | a scribbler    | enough squares, and two letters typed or more for each; an erasure is no letter                                                                                    |
| `all-rounder`  | an all-rounder | anyone else who placed a square                                                                                                                                    |

**Choosing.** A person takes the rarest kind they meet, by the fixed `rate` of each kind in
`PERSONALITY_RULES`: the share of people who meet it. A tie goes to the table's order, which is
the order above, rare to common. Nobody else's personality enters into it.

The rates are from finished games of two people or more over 50 squares, 186 people, read as totals
on 2026-12-25. The steady hand and the regular were each met by fewer than five of them, so both
are set at 0.02. The steady hand goes first: it is one person's own doing, while everyone but
whoever missed a sitting can be a regular at once. The scribbler is common because a big
room types over itself a lot, so someone is a scribbler when little else stands out.

**Open: small grids.** Too few finished games of 50 squares or fewer had two people or more to
measure, so minis read these rates too. In a mini, three squares can be a fair share of the
grid, and a cameo's "dropped in" may be the wrong thing to say. The rule stays at 1 to 3
squares on every grid until there are games enough to tell.

## Rooms

| Placers | What they get                                                                                        |
| ------- | ---------------------------------------------------------------------------------------------------- |
| 1       | Nothing. A personality is how someone solved beside other people                                     |
| 2       | One each, usually different. There is no workhorse: between two people that is a table with two rows |
| 4       | One each, usually three or four different ones                                                       |
| 8       | One each. A share of the grid is smaller, so cameos and all-rounders are likelier                    |
| 12      | The same rules. Repeats are ordinary and nothing is done to avoid them                               |

Someone who joined and placed nothing has none, and keeps their name and colour. A game that
was not finished has none for anyone. There is no smallest grid, since the promise is everyone
who placed a square.

## The words

A name, and one counted line under it. `copy/personality.yaml` holds them;
`vectors/endgame/personalities/keys.json` lists the keys and `lines.json` pins which one is said.

- A line has no subject, so the same words serve yours and everyone's.
- A line never says "only", never sets one person beside another, and never mentions a wrong
  letter or typing over somebody. The catalog's banned list holds this.
- An all-rounder's line counts answers. A workhorse's counts squares, and two people's squares one
  under the other would be a ranking.
- Yours is a sentence: "You were a wanderer tonight." That holds on the evening of the finish.
  At any other time it reads "You were a wanderer in this puzzle."

**No name means two things.** `names.json` lists every title name, its alternates and the kinds kept
for later, and a test holds the two sets apart, wire kinds included. That is why a headliner's
kind is `top-billing`: `headliner` is the ceremony's kind for The one-liner. One case is known and
left: `steady-hand` is also a kind kept for the hidden achievements, for the same deed at twenty
squares. It takes another name if it is ever built.

Nine of these names are also on the share card, which still prints the older titles
(`TITLES.md`) under other rules. In one game the card can call a person The wanderer and this
document call them a homebody. The two sets must not be on screen together, and the card
follows before or with the first screen that shows a personality.
