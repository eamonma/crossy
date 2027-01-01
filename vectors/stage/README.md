---
status: normative
---

# Stage vectors

When a puzzle is solved its board can put on a show: letters leave their squares, a black square opens its eyes, the
lights go down. This folder pins how a show is written down, what is left of one that is malformed, and where
everything is at any moment (PROTOCOL.md section 12, "A show"). Precedence when sources disagree: these vectors, then
PROTOCOL.md, then any implementation.

`packages/stage` runs every file, `packages/protocol/src/stage.ts` has the types. Every app that plays a show runs
them all.

| file           | what it pins                                                 |
| -------------- | ------------------------------------------------------------ |
| `reading.json` | what is left of something malformed, too much or not known   |
| `scenes.json`  | where everything is at a given millisecond, and its painting |
| `sounds.json`  | what is heard and when                                       |

## The format in one example

The black square in the middle wakes, and the three letters of CAT come together above it:

```json
{
  "props": [
    {
      "id": "prop 0",
      "at": [1, 3],
      "shapes": [{ "path": "M0 0 L1 0 L1 0.5 Z", "color": "#e0733d" }]
    }
  ],
  "events": [
    { "at": 1, "for": 0.5, "who": ["square 2 2"], "eyes": 1, "size": 1.5 },
    {
      "at": 2,
      "for": 0.6,
      "who": ["letters of CAT"],
      "to": [1, 1],
      "row": 1.1,
      "each": 0.1
    },
    { "at": 3, "for": 0, "sound": "bell", "note": 84 }
  ],
  "home": 5,
  "still": 4
}
```

A player is handed the show, the solved grid as rows of letters with `#` for black, and the time in ms. It needs
nothing else, and no show by name.

## The show

- Times are in seconds from the last letter's ending, and places are `[column, row]` in squares from the grid's top
  left corner, both from 0. An actor's name says its row first.
- An event begins `at` a time and takes `for`. What it changes holds until another event changes the same thing.
- An event goes from what was there as it begins, so two that overlap run into each other without a jump.
- An event with a list of actors is done by each, one `each` later than the one before. `swing` has no `each`.
- At `home` everything starts back to its place by itself, and nothing of the show happens after it.

**Every letter is back.** What a show did to anything is multiplied by `back`, which is `1 - glide((t - home) / 0.8)`.
So 0.8 seconds after `home` the board is the finished board, whatever the show said. The show is over, and is so long,
0.1 seconds later. This is the stage's rule and no show can change it.

## Who

| name                                                 | who that is                                                |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| `letter 2 9`                                         | the letter in row 2, column 9                              |
| `square 2 9`                                         | the black square there                                     |
| `cell 2 9`                                           | the paper of that letter's square, which has a color alone |
| `letters of CAT`, `cells of CAT`                     | those of an answer, first to last                          |
| `letters in row 3`, `squares in column 4`, and so on | those of a row or a column                                 |
| `letters`, `squares`, `cells`                        | all of them, row by row                                    |
| `prop 0`                                             | the show's own, by its place in `props`                    |
| `board`                                              | all of it: it goes `by`, `turn`, `size` and `shake`        |

- An answer is two or more letters in an unbroken run. Where there are two alike it is the first across, then down.
- Somebody who is not there does nothing.

## What an event can say of them

| said    | until said | what it is                                                                                   |
| ------- | ---------- | -------------------------------------------------------------------------------------------- |
| `to`    | its place  | goes there. With `row`, the first goes there and each of the rest this far right of the last |
| `by`    |            | goes this far from where it is                                                               |
| `hop`   |            | how high it jumps on the way: `hop * sin(pi * k)`, `k` being how far on the event is         |
| `turn`  | 0          | degrees, clockwise, about its own middle                                                     |
| `swing` | 0          | degrees that all of them turn about `pivot` as one. Without a pivot it is about the first    |
| `size`  | 1          | how large                                                                                    |
| `see`   | 1          | how solid. A prop's is 0 until it is said                                                    |
| `shake` |            | how far it trembles, in squares, dying away over `for`                                       |
| `glow`  | 0          | over 0.05 it is drawn above the dark                                                         |
| `eyes`  | 0          | of a black square: how far they are open. Past 1 they are wider too                          |
| `look`  | ahead      | of a black square: to a place, or to an actor that it follows                                |
| `paper` | 0          | over 0.5 a letter is one cut out of a magazine                                               |
| `color` | its own    | `#rrggbb`, there at once. Gone when half of the way back is done                             |

- A letter or a square whose place is `[c, r]` has its middle at `[c + 0.5, r + 0.5]`. A prop's own 0 0 is at its
  place.
- `trembling` at a moment is `k = shake * (1 - how far on)`, right by `k * sin(71 t + n)` and down by
  `k * cos(57 t + 2 n)`, where `n` is the actor's number: the squares of the grid row by row, a letter's paper being
  the one before it, then the props, then the board.
- `ease` is how an event goes, `u` being 0 to 1:

| ease     |                                                                       |
| -------- | --------------------------------------------------------------------- |
| `glide`  | `4u³` up to one half, then `1 - 4(1 - u)³`. What it is where not said |
| `even`   | `u`                                                                   |
| `settle` | `1 - (1 - u)³`                                                        |
| `past`   | `1 - 2.7(1 - u)³ + 1.7(1 - u)²`: a little past, and back              |
| `rush`   | `u³`                                                                  |
| `fall`   | drops and bounces three times, below                                  |

`fall`, with `n = 7.5625`: under `1/2.75`, `n u²`; under `2/2.75`, `n (u - 1.5/2.75)² + 0.75`; under `2.5/2.75`,
`n (u - 2.25/2.75)² + 0.9375`; then `n (u - 2.625/2.75)² + 0.984375`.

## The room

- `dark` is how far the lights are down, 0 to 1, over the whole board: `#0b0d1a`, `0.84 * dark` solid.
- `torch` is `[column, row, wide]`, a round hole in the dark, this many squares from its middle to its edge. It is
  clear to 0.7 of the way out and closes evenly from there. Its width changes in 0.3 seconds at the most, and gently. One
  that is off opens where it is next wanted, and one that is on goes there.
- The lights come back up with everything else, in 0.6 seconds from `home`.
- **The lights never flash.** A change of `dark` takes 0.2 seconds or more, and one that begins under 0.4 seconds after
  the one before is passed over.

## What is painted, in order

1. The bare grid is each app's own: lines, white squares, numbers, and a white square behind every black one.
2. The paper that has a color.
3. What is under the dark.
4. The dark, when there is any.
5. What is above it: what glows, a square whose eyes are open more than 0.05, and a letter on paper.

- In 3 and in 5, what has left its place, its turn or its size lies over what has not. A tremble does not count. Of those that have, the one that first
  did so last lies highest. Otherwise the order is the grid's, row by row, and then that of the props.
- The `board` turns and grows about the middle of the grid, with everything on it, the dark too.
- What is not seen at all, or has no size, is not painted.

**A black square that has woken** is rounded: `0.2 * up` of its side, `up` being `eyes` or, when it has left its
place, at least 0.6. Each eye is a circle 0.2 wide from its middle, 0.22 to either side and 0.05 up, `#f1ede2`. The
pupil is 0.105, `#141317`, and goes 0.085 towards what it looks at. The eyes are as high as they are `open`, as wide as
`wide`, and not there at 0.03 or less. They blink:
`open` is a tenth of itself while `|frac(0.31 t + 0.17 n) - 0.5| < 0.016`.

**A letter can be read, by day and by night.** `ink` has a color for each light, and null is the app's own ink. How
light a color is, `l`, is `0.3 r + 0.59 g + 0.11 b` of 0 to 1. What a letter stands on is the color of the paper of the
square its middle is in, or of a black square that has not left that place (0.1 where it has no color), or 1 by day and 0.19 by
night. It is 0.05 in both when the letter glows, the dark is 0.5 or
more and the torch is not on it, which it is within 0.85 of its width. A letter has the color it was given when that
is 0.25 or more from what it stands on at two or more of four points, each `0.2 * size` from its middle to one side and
as much up or down, so one that lies across an edge has it where half of it can be read. One that glows with no color is `#ffd766`, until half of the way
back is done. Any other is null on the app's
own paper, and elsewhere `#1c1a17` where that is over 0.5 and `#f1eee6` where it is under.

**A letter on paper** has a scrap behind it: `paper` is the scrap's color and its own ink, one of six pairs, and which
of six faces it is set in. By its number `n`: the pair is `5 n` and the face `7 n`, each modulo 6. The scrap is four
corners, each 0.46 out from the middle and out of true by `(((73 n + 41 k) mod 17) / 17 - 0.5) * 0.16`, `k` being 1 to
8 for x and y of each corner from the top left, clockwise.

| pair | scrap     | ink       | face | name     |
| ---- | --------- | --------- | ---- | -------- |
| 0    | `#f6efdc` | `#1b1a18` | 0    | `serif`  |
| 1    | `#d8352a` | `#fff7e8` | 1    | `tall`   |
| 2    | `#1d2a4d` | `#f8e7b8` | 2    | `typed`  |
| 3    | `#f4c02e` | `#1b1a18` | 3    | `heavy`  |
| 4    | `#cfe0dd` | `#122a2c` | 4    | `italic` |
| 5    | `#f0a8b8` | `#391019` | 5    | `plain`  |

## Sounds

- A `sound` is one of fourteen names, at the event's time, with a `note` as a midi number where one is said. What each
  sounds like is each app's own.
- The last is `home`, a quiet chord, when the show is over and everybody's colors return.

## Less motion

Nothing moves and nothing is heard. The one moment that the show names as `still` is held: the scene at that time, as
it is painted. Where a show names none it is the last before `home`.

## What is not known, or not sound

- What cannot be read was never said, and a name nobody knows is passed over. An event with no time, or that is left
  saying nothing, is not there. Nothing throws.
- A number is held to its bounds, and kept to three places: a place, `by` and `row` within 50, `hop` 0 to 20, `turn` and
  `swing` within 3,600, `size` 0 to 20, `see`, `glow`, `paper` and `dark` 0 to 1, `eyes` 0 to 1.5, `shake` 0 to 2, `each`
  0 to 2, a torch 0 to 50 wide, a `line` 0.01 to 5, a note 24 to 108 and whole.
- `for` is written out where it was not said: 0.5 for the lights, the torch and a swing, 0.4 for a shake, and otherwise 0.
- `home` is 1 to 14.1, so a show is 15 seconds at the most. Where not said it is half a second after the last event ends. An event
  that begins at `home` or later is not there.
- `still` is 0 to `home`, and `home` where not said.
- At most 160 events, 24 props with 12 shapes each, and 120 names in an event. What is past that is passed over. A show
  over 48 KiB of JSON once it is read is none at all.
- A path is the letters `M`, `L`, `Q`, `C` and `Z` with absolute coordinates, every letter written out, as in
  `vectors/boards/README.md`. Nothing else is a path, so no words, link or markup can be in one.
- A prop keeps no name of its own: it is `prop` and its place in the list. So no string in a show that was read is
  anything but a word of this page, an answer's letters, a color or a path. One with no shape left is not there, nor
  one whose id another had first.
- A show that has been read and is read again is the same.

## Case shapes

- An expected object constrains the fields it lists, and an expected list has the same length and order. An expected
  null is also a field that is not there. Numbers agree within 0.001.
- `reading.json`: `given` is JSON as it came, `then` the whole of what is left, or null.
- `scenes.json`: `given` is `rows` and a `show`, `then` is `length` and `still` in ms and `at`, a list of `ms` with what
  is there: `board`, `dark`, `cells`, `letters`, `squares` and `props`, each by its place in the grid (row by row from 0)
  or in the list. A null there is one that is not painted. `over` is the numbers of some things in the order they are
  painted, lowest first, as `letter 3` or `dark`.
- `sounds.json`: `given` is a show, `then` is `at` in ms, `sound` and `note`.
