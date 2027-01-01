---
status: normative
---

# Board vectors

A maker can dress a puzzle: how its board looks while people solve it, and what the board turns into once they
have. This folder pins how that is written down and where everything is at any moment (PROTOCOL.md section 12, "A
picture on the board"). Precedence when sources disagree: these vectors, then PROTOCOL.md, then any implementation.

`packages/boards` runs every file, `packages/protocol/src/boards.ts` has the types. Every app that plays an ending
runs the files marked "player".

| file            | what it pins                                                | who runs it |
| --------------- | ----------------------------------------------------------- | ----------- |
| `holds.json`    | what each board has, after the changes of those before it   | player      |
| `squares.json`  | when each square is reached, for each way of coming         | player      |
| `moments.json`  | where everything is at a given millisecond, and less motion | player      |
| `drawings.json` | what a drawing paints, and where, at any point of its way   | player      |
| `reading.json`  | what is left of something malformed or not known            | player      |
| `limits.json`   | what is too much to be read                                 | player      |
| `steps.json`    | what changes between two boards, in order, and how long     | server      |
| `cut.json`      | what everybody is sent, and what waits for the solve        | server      |

## The format in one example

A river in the black squares that floods the grid, and then three letters that light up:

```json
{
  "things": [
    {
      "id": "river",
      "drawing": {
        "box": [0, 0, 500, 500],
        "paths": ["M200 0 L300 0 L300 500 L200 500 Z"],
        "marks": [
          { "path": 0, "color": 1, "line": [0, 400], "ease": "gentle" },
          { "path": 0, "color": 0 }
        ]
      }
    }
  ],
  "boards": [
    {
      "things": {
        "river": {
          "shown": 1,
          "frame": { "x": 0, "y": 0, "w": 5, "h": 5 },
          "colors": {
            "day": ["#14657a", "#d8efea"],
            "night": ["#0f4b60", "#123744"]
          }
        }
      }
    },
    {
      "ms": 4000,
      "hold": 500,
      "things": { "river": { "state": 1, "moves": [0, 0.75] } },
      "lit": { "cells": [5, 6, 8], "line": "SEA", "when": [0.75, 1] }
    }
  ]
}
```

There are four ideas, each inside the one before: a **strip** of boards, the **things** on them, the **drawing** of a
thing, and the **marks** a drawing is made of.

## The strip

- A strip is `things` and `boards`; people solve on the first board, and the last is how the puzzle ends.
- A board says only what is different on it, one property at a time, and a change holds until a later board changes
  the same property.
- The first board says what is on it and nothing else: `dark`, `gone`, `lit` and a thing that lies `over` the letters
  are never said there, and a thing is on it or not, never in part.
- A board takes `ms` to come from the one before, and then stays for `hold`.
- `ms` is 1,000 and `hold` is 0 where they are not said.
- `when` is which part of `ms` a change takes, `[0, 1]` where it is not said, and two equal numbers are at once.
- Before `when` a thing is as it was on the board before; after it, as it is on this one.

A player needs nothing but this. How long things take when a maker has not said is the server's (`steps.json`): it is
worked out once and written into `ms` and `when`, so a later change of taste never changes a puzzle that is out.

## The things

- A thing is an `id` and what draws it: `drawing`, or `picture`, the hash of a maker's own.
- The first thing lies lowest, and no board changes the order.
- `on` keeps a thing to the `black` squares or to the `open` ones; without it a thing is drawn wherever it lies.
- `over` lifts a thing over the `dark` that comes down, or over the `letters`; without it a thing is under both.

What a board can say of a thing, and what it is until a board says it:

| property   | until said | what it is                                                                   |
| ---------- | ---------- | ---------------------------------------------------------------------------- |
| `shown`    | 0          | how much of it has come, 0 to 1                                              |
| `way`      | `once`     | how it comes and goes, below                                                 |
| `state`    | 0          | how far its drawing is on its own way, 0 to 1                                |
| `strength` | 1          | how solid it is, 0 to 1                                                      |
| `colors`   | none       | `{day, night}`, two lists of `#rrggbb` of one length, which marks count into |
| `frame`    | none       | `{x, y, w, h}` in squares from the grid's top left corner                    |
| `alt`      | null       | the maker's words for whoever cannot see it                                  |
| `when`     |            | of this board alone: when all of the above but `state` changes               |
| `moves`    | `when`     | of this board alone: when `state` changes                                    |

- A thing without a `frame` is not there.
- A thing that comes is from its first moment as this board has it, except that its `state` begins at 0.
- A thing that goes stays as the board before had it.
- `strength`, and the fading of a thing that comes `once`, are of the whole thing, as of one picture, and not of each
  mark in it.
- `shown` and `state` go evenly. `strength`, `frame` and `dark` go gently (below). Colors are mixed evenly, each of
  red, green and blue by itself.

What a board can say of the letters, which are the room's own and drawn by each app:

- `dark` is `{to, when}`: how far the lights are down, 0 to 1.
- `gone` is `{cells, way, when}`: the squares whose letters have left.
- `lit` is `{cells, line, way, when}`: the squares whose letters shine, and what they spell, for a screen reader.
- A list says all its squares anew, so an empty one brings every letter back.
- Squares in both lists stay. The new ones come one after another in the list's order, or by a `way`. Those left out
  go all together. Where some go and some come, the going has the first quarter of the time.

## The ways of coming

Over the squares, each square is a window on the thing. It opens from its middle to `s` of its side. Every square
starts `late`, a number from 0 to 1, and takes 0.28 of the time: `s = settle((p - late * 0.72) / 0.28)`, held to 0
and 1, where `p` is `shown`. With `x` and `y` from 0 at the grid's first column and row to 1 at its last, held to
that past the grid's edge, and 0.5 in a grid one square wide:

| way       | `late`                                                      |
| --------- | ----------------------------------------------------------- |
| `once`    | no windows: the whole thing is `gentle(p)` solid            |
| `top`     | `0.86 y + 0.14 x`                                           |
| `foot`    | `0.86 (1 - y) + 0.14 x`                                     |
| `left`    | `0.86 x + 0.14 y`                                           |
| `right`   | `0.86 (1 - x) + 0.14 y`                                     |
| `centre`  | the distance from `(0.5, 0.5)`, divided by that of a corner |
| `scatter` | the number below                                            |

`scatter` looks like chance and is a rule. In whole numbers of 32 bits without a sign, keeping the low 32 bits of each
product: `n = (row + 128) * 256 + (column + 128)`; twice, `n = (n xor (n >> 16)) * 73244475`; then
`n = n xor (n >> 16)`; `late` is `n / 4294967296`.

In a list of squares the way is `turn` when none is said. Each of `n` squares then has an equal share of the time, one
after another: `settle(p * n - i)`, held to 0 and 1, for the square at `i`.

## A drawing

- A drawing is a picture made of marks: `{box, paths, marks}`. `box` is `[x, y, w, h]` in units of its own. It is laid
  on the thing's `frame`, and nothing outside it is drawn. A look made from a grid has 100 units to a square.
- A drawing has no clock. It is a rule from one number, `state`, to what is painted.
- `paths` are written once and named by their place in the list, from 0. A path is the letters `M`, `L`, `Q`, `C` and
  `Z` with absolute coordinates, every letter written out, as SVG and the browser's `Path2D` read them. What is inside
  is by the nonzero rule.
- A mark is one of three: `path`, filled, or drawn along with a `line` this wide; `glow`, soft light this far from the
  mark's own middle; or `marks`, a group. Marks are painted in order.
- `color` counts into the thing's `colors`, from 0. It is 0 where not said. A color that is not in the list is not
  drawn. Night is the other list and nothing else.
- A line has round ends and round joins. `cut` takes its ends off square. A line no wider than 0 is nothing.
- A glow has the mark's color: whole in the middle, 0.4 of that at 0.35 of the way out, nothing at the edge, and even
  between those.
- `at` is a list of places, and the mark is drawn once at each: `[x, y, turn, size, late]`. The last ones may be left
  off: `turn` is 0 degrees, clockwise, `size` is 1 and `late` is 0.
- `in` is a path, in the units of the place. The mark is seen only inside it, and it does not move with the mark.
- `x`, `y`, `turn` and `size` are where a mark is from its place, and `see` is how solid, 1 where not said. `see` in a
  group is multiplied into each mark of the group.
- So a point of a path is made `size` larger, turned, moved by `x` and `y`, cut by `in`, and the same again by the
  place; then by the group around it.

Any of `x`, `y`, `turn`, `size`, `see`, `line` and `color` may be a list in place of a number: the mark passes through
those values, evenly spaced. Between two colors it is their mix.

- `when` is which part of `state` the mark moves in, `[0, 1]` where not said. A place's `late` is added to both ends, and to those of every mark in a
  group that is drawn there.
- `ease` is how it goes from the first value to the last, with `u` from 0 to 1:

| ease     |                                                          |
| -------- | -------------------------------------------------------- |
| `even`   | `u`, and what it is where not said                       |
| `gentle` | `4u³` up to one half, then `1 - 4(1 - u)³`               |
| `settle` | `1 - (1 - u)³`                                           |
| `past`   | `1 - 2.4(1 - u)³ + 1.4(1 - u)²`: a little past, and back |

Past the last value a mark goes on as it was going between the last two. Colors stop at the last.

## How long things take

The server's alone, for whatever a maker has not said. A change `comes`, `goes` or `changes`, and a thing's own way
`moves` beside that.

1. First the lights go up or down (900 ms for the whole of it), letters leave (500) and lit ones go out (500).
2. Then what is there goes (1,000), changes (1,400 for colors, 1,000 for a frame, 800 for strength, the longest of
   them) and moves (the thing's own `ms`, or 1,000), all at once.
3. Then what comes, comes (1,800), one after another, and each moves as soon as it is there.
4. Then letters return (500).
5. Then letters light: 240 for each new one, never under 900 nor over 4,200, and 500 more if others go out first.

Part of the way takes part of the time. Each of the five waits for the whole of the one before. If that is more than
15,000, all of it goes faster. A board's `ms`, where it was said, is kept and shared out in the same parts, and a `when`
or `moves` that was said is kept too.

## What is sent before the solve

`art` is made from the first board and from nothing else, and it holds only what is painted there. Movement is worked
out and dropped, sizes are worked into the paths, colors and paths nobody sees are left out and the rest counted
anew, a mark that is outside its box or its cut is left out, and the box is drawn in to what is left. A thing has no id,
and `over` is not said. What lies hidden under another mark is still sent, since that is not worked out: a drawing says
`see` 0 until such a mark is wanted. The whole strip, its first board too, is the `ending`.

## Less motion

Nothing moves: the last board is laid over the first, `gentle(ms / 600)` solid.

## What is not known, or not sound

- What cannot be read was never said, and what has a name nobody knows is passed over. So a thing that nothing known
  draws is not there, and a mark with no path, glow or group is not drawn.
- A strip over a limit is not read at all, and the puzzle ends without it. Six boards, 15,000 ms with every `hold`,
  twenty things, 1,200 shapes and 96 KiB. A shape is a mark that is not a group, once for each place it is drawn at.
  The bytes are those of the JSON. A layer of `art` has the last two limits by itself.
- At most 64 colors in a list, 256 values for a number that moves, and four marks inside each other.

## What the format cannot do

It cannot squash or mirror a mark, fade one color into another across a shape, blur, or blend other than by laying one
color over another. It holds no words and no fonts. It has no random numbers and no rules about the grid: whoever makes
the drawing works those out. A look that needs more is made another way, or the format gets a new name for it, which
older apps pass over.

## Case shapes

- An expected object constrains the fields it lists, and an expected list has the same length and order. An expected
  null is also a field that is not there.
- Numbers agree within 0.001, or within 0.01 in `drawings.json` and `cut.json`. Each of a color's red, green and blue
  agrees within 1. Coordinates in a path agree as numbers, within 0.1.
- `grid` is `{cols, rows}`. A cell is counted row by row from 0.
- `holds.json`: `given.strip`, and `then.boards`, each with the `things` that are there, in order.
- `squares.json`: `given` is `grid`, `way` and `p`, `then` is `[column, row, s]` for some squares.
- `moments.json`: `given.grid`, `given.strip` and `then.at`, a list of `ms` and the `moment`: the board it is on or on
  its way to, `k`; the things there; `dark`; and `gone` and `lit` as `[cell, how far]`, those at 0 left out.
  `then.length` is the whole of it in ms. The cases with `lessMotion` have `[ms, how solid the last board is]`.
- `drawings.json`: `given` is `drawing`, `state` and `colors`, one list. `then` is every shape painted: `path` or
  `glow`; `m`, the six numbers `[a, b, c, d, e, f]` of its transform as SVG's `matrix` has them; `color`; `see`; `line`;
  `cut`; and `inside`, the paths it is cut by, outermost first, each with its own `m`. What cannot be seen is left out.
- `reading.json`: `given` is JSON as it came, `then` is what is left of it. `as` says which of the three it is:
  `strip`, `layers` or `drawing`.
- `limits.json`: `given` says how much there is of each, and `then` which limits are passed. The runner makes the strip.
- `steps.json`: `given.strip` and `given.k`, and `then.ms` and `then.steps`, each `of` a thing or of `dark`, `gone` or
  `lit`, `what` it does, and `from` and `to` in ms.
- `cut.json`: `given.strip`, and `then.art` and `then.ending`, null where there is nothing to send.

`cut.json` also has the rule that a guess is worth nothing: for each case `given.others` are strips with the same first
board and something else later, and every one gives the same `art`, byte for byte.
