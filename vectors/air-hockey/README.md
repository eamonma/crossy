---
status: normative
---

# Air hockey vectors

The rink on a crew's floor, how the glass runs in it, and how the animals play, worked out. What the game is
and why is `design/crews/AIR-HOCKEY.md`. Names like `glass.drag` below are keys of
`packages/air-hockey/air-hockey.json`, which every platform reads and none repeats.

| File         | Pins                                                                         |
| ------------ | ---------------------------------------------------------------------------- |
| `rink.json`  | the wall, the goals, where a mallet may be, where a serve lies, and the dice |
| `glass.json` | a glass over two seconds: alone, off the walls and posts, and among mallets  |
| `mind.json`  | each way of playing over ten seconds against a hand that swings to and fro   |

`packages/air-hockey`, the iPhone's `CrossyFloor` and Android's `:floor` read all of them. The cases were worked out by the first
and are met by the second, which was written before it and tuned on phones. A reader fails on a file here that it does not know.

`within` is how far a number may be from the one written, and a speed may be ten times as far. Numbers
are doubles, and `sin`, `exp` and `atan2` are the platform's own.

## Time

Everything goes in steps of 1/`steps` seconds, whatever the screen does, and what is drawn lies between the last two. In a
step the mallets go first, each to exactly where it is to be, and then the glass.

## The rink

Points of its own, x right and y toward the reader, from the far left corner; the same rink for every
screen and every crew. It is a box with round corners (`rink.corner`), and across each end is a goal, `rink.gap`
of its width, with a round post at each side. `wall` in `rink.json` is how far a point is outside
the wall, and the way out. Where `isOpen`, there is no wall.

Speeds and pushes below are for a rink half as long as `rink.tuned`. Each is multiplied by
`pace`, which is `rink.halfLength` over that, so that a shot takes as long to get there.

A mallet stays in its own half with its edge a whole `glass.radius` from the line, and inside the wall (`keep`): the line and
then the wall, four times over. A glass on the line is so in reach of neither, and is never pinched between two.

## The glass

In a step:

1. It slows, to `exp(-glass.drag × step)` of its speed and by `glass.grip × pace × step` more, and no lower than still.
2. It goes its way. For each mallet, find where on the way the two meet, with the mallet going its own way in the
   same step. If they come together there, what they come together by is turned round, `1 + glass.mallet` of
   it, and the speed is held to `glass.fastest × pace`. It goes on from there for what is left of the step.
3. In front of a goal it goes in once its middle is `rink.goes` past the line, and stops for good; or it comes off a
   post. Anywhere else it comes off the wall, twice in a corner, with `glass.wall` of what it had across the wall and all
   it had along it.
4. If it is still inside a mallet it is pressed against the wall, and slips out round the mallet, two degrees at a
   time and to either side in turn, to the first place that is inside the wall.

A mallet's own speed is evened out over `mallet.evens`, and held to `mallet.fastest`, since a finger's is uneven.
`knocks` is the hardest each was met over the whole case, and `side` the wall of the hardest one: -1 left, 1 right, 0 an end.

## The animals

The four `ways` of playing, and which title's animal plays which (`plays`). One that is not listed plays
`steady`. Chance is mulberry32 from a seed, so that a case is always the same. `mind.json` begins with `serve`, and after
a goal with `again`; the mallet of the other side is at `hand.at + hand.swing × sin(hand.rate × t)`. `ahead` is how many
goals the animal is ahead: well ahead it does the lesser thing more often, and well behind never and is a
little sharper. The order in which the dice are asked is part of a way of playing: `mind.ts` has it.

The rules of a match are numbers under `match`, and are in words in `design/crews/AIR-HOCKEY.md`.
