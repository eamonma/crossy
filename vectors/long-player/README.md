---
status: normative
---

# Long Player vectors

The back of a solved puzzle, worked out: where every square's piece of the line begins and ends and in which
colour, how names are said, shortened and set, and what stands on the label. What it is and why is
`design/crews/LONG-PLAYER.md`. Names like `line.long` below are keys of
`packages/long-player/long-player.json`, which every platform reads and none repeats.

| File           | Pins                                                                                    |
| -------------- | --------------------------------------------------------------------------------------- |
| `letters.json` | how wide words are, where their strokes run, and which letters there are                |
| `names.json`   | who is said, in what order, whole or shortened, on which ring, and where                |
| `winding.json` | the disc, the line that winds into it, the label and the pin                            |
| `line.json`    | the pieces of the line: from which square to which, and whose colour                    |
| `label.json`   | the title, the day and the time: their lines, their size and where they stand           |
| `baked.json`   | a whole back at a few points: how high it is, which way it faces, its colour, its sheen |
| `held.json`    | how large the back is in the hand, beside the front, and as it turns                    |

`packages/long-player`, the iPhone's `CrossyLongPlayer` and Android's `:longplayer` read all of them. All but
`baked.json` were worked out from the rules on this page by a second program and not by that package; `baked.json`
was taken from the package once its pictures were right. A reader fails on a file here that it does not know.

Each file has `within`, how far a number may be from the one written: lengths in thousandths of the
puzzle's longer side, angles in degrees. Words, counts and slots are exact, and so is the order of every
list. No case has a letter of a solution (INV-6): a puzzle here is who, in what order, and where it is black.

## Lengths

A back's longer side is 1000, and its shorter one is as `held.json` says, which on an oblong puzzle is a little more than the
squares would have it. `half` is half of its shorter side, and everything round is about the
puzzle's middle. A letter is as large on an oblong puzzle as on a square one, down to a `half` of `slab.least`: one
that is narrower is worked out as if it had that, and all of it is drawn smaller about the middle by its own
`half` over that. The cases begin after that is done.

## `letters.json`

`letters.cuts` has a letter's width, its two sides and its strokes, 100 high and standing on 0 with y down.
`M x y` lifts the cutter and starts there, `L x y` goes straight, and `E cx cy rx ry from to` goes round in as
many equal straight steps as `|to - from| / letters.step`, rounded up. The first point of an `E` follows the
point before it, joined to it by a line.

A letter that is not in `cuts` is one with a stroke through it (`crossed`: the letter, and the stroke), or a
letter with one mark (`accented`: the letter, and the mark's name). A mark is moved right by half the
letter's width, or by `letters.middle` where that has the letter, and up by `letters.tall.by` where
`letters.tall.of` has it and the mark is not one that goes `under`. Words are composed (NFC) before any letter is
looked for. Words with a letter that is none of these are not cut: they are drawn in the phone's own face.

Between two letters is `room` of the left one's right side and of the right one's left side, and `closer` of the
pair as written, where that has it. A space is `space`, and after one there is `unspaced` and no `room` and no
`closer`. A first letter has nothing before it.

In a case, `width` and `strokes` are for words 100 high, `ends` the first and last point of some strokes by
their number, and `cut` is false for words that are drawn in the phone's own face. **In every file such words
are taken to be as wide as they are high for each character**, since the face is the phone's.

**Words cut to a room** are the words themselves where they fit. Otherwise the last character goes, spaces at
the end go, and `…` is put on, until that fits.

## `names.json`

`given` has `people`, who placed a square in the order of their first one, each with a `name`, or null for
somebody who is not in the crew, and the `slot` they wore, or null; `there`, those of the crew who had a seat
and placed none, with the slot they wear in the crew; `others`, how many who had a seat are not in the crew;
and `half`.

**Who is said.** Everyone in `people` with a name, then `there`, each with one drop of their colour. Then,
where `others` or the number of nameless `people` is above zero, one entry for the larger of the two, counted in
the reader's own words, `1 other` or `3 others`, with a drop for each nameless one, `names.drop.most` at the most,
or with one of slot null where they placed none.

**An entry's width** is its drops, `2 × drop.r` each and `drop.apart` between them, then `1.6 × drop.apart`, then its
words `names.high` high.

**Rings.** Names stand on one ring or on two, each with an arc over the disc, read along its top, and one under
it, upright too. The outer line is `half - names.edge` from the middle and the inner one `names.lines` nearer.
An arc is `names.arc` degrees, and has the room of that at the line plus `names.middle × names.high`. The names
are dealt to the arcs in the order they are read: over, under; or outer over, inner over, inner under, outer
under. They stay in their order, `names.between` apart. Of all the ways to deal them, the one whose fullest arc is
least full, full being what is in it over what it has room for; of ways that are equal to a billionth, the one
that puts more in the first arc where they differ. It fits where no arc is more than full.

**Shortening** is the same for everyone. The first of these that fits:

1. Whole names on one ring.
2. Whole names on two.
3. Initials on one ring: the last word of a name of two or more becomes its first character and a full stop,
   where that is shorter.
4. Initials on two.
5. Initials on two, each cut to a room (above) that starts at the widest and is `names.narrower` less each time.

The entry that counts the others is never shortened.

**Where.** On an arc the entries stand together about its middle, -90 degrees or 90. The line they are measured
along is `middle × high` above the feet of the letters. `r` is where the feet of the letters stand: on the line
over the disc, and `names.high` further out under it. `at` is the middle of an entry's words, and each drop has its
own place, its middle on the measured line.

## `winding.json`

`given` has `half`, `rings`, `placed`, how many squares are in the order, and `unknown`, how many white squares are
not.

- `disc`: `half - names.edge - (rings - 1) × names.lines - disc.under`.
- The line runs from `outer`, which is `disc - line.edge`, to no further in than `line.inner` past a label of
  `least`, the smaller of `label.r` and `label.share × disc`.
- It has a piece for each square in the order, then, where there are both, one piece's room for the pin, and then
  one for each unknown square: `n` pieces.
- `pitch`, from one turn to the next, is the smaller of `line.most` and the root of
  `π × (outer² - inner²) / (line.long × max(1, n))`. A piece is `line.long × pitch` long.
- It starts at the top and goes clockwise, and after a turn of `a` radians is `outer - pitch × a / 2π` from the
  middle. The end of piece `k` is at the `a` where `outer × a - pitch × a² / 4π` is `k` pieces long. `turns` has some.
- `label`: the largest of `least` and the smaller of `label.single × disc` and what the line leaves, `label.apart`
  and half a pitch inside where it ends. So a mini has a large label, as a single has.
- `pin`: the middle of the brass pin, from the puzzle's middle: on the line, `pin.r + pin.apart` past where the last
  square of the order ends, that length taken at the radius there. Null where nothing is in the order.

## `line.json`

`given` has the `order`, `squares` and the slots of `people` as the floor is sent them, and `white`, how many
squares are white. A piece of the line is one person's squares that follow one another: `slot`, and `from` and `to`,
the numbers of its first square and of the one after its last. Two people who wore one colour are two pieces. Two
pieces of one person are one, whatever the squares. `unknown` is the white squares that are not in the order: they are
cut after the pin and not filled.

## `label.json`

`given` has the `title`, `facts`, the day and, where it is known, the time, and `r`, the label's radius. A line has
its `words`, its size `high` and `y`, where its letters stand, down from the middle; it is centred. A line has the room
of the circle `label.edge` inside the label at whichever of its top and its foot is further from the middle.

**The title** stands over the hole, its last line `title.from` above the middle and the lines `title.lines × high`
apart. `title.sizes` has the largest and smallest size of one line, of two, and so on. From one line on, and from
the largest size down by one, the first that fits: of every way to break the words into so many lines, the one whose
fullest line is least full, ties as in `names.json`. Where nothing fits it is set in three lines at the smallest size
of all, each with as many words as go in, and the last, or one whose first word alone does not go in, cut to its room.

**The facts** stand under it, the first line `facts.from + high` below the middle and the lines `facts.lines × high`
apart. From the largest of `facts.sizes` down, the first at which each fits on a line. Failing that, from
`facts.wrapped` down, the first at which they fit with each broken where a line is full, a fact always starting a
line. Failing that, the smallest, each cut to its room.

## `baked.json`

`given` is a whole puzzle and `dark`. `then.points` has points of the back: `high`, how high it stands; `facing`, right
and up; `colour`, 0 to 255; and `sheen` (`sheen` in the numbers). `within` has a tolerance for each. The points keep off
the edges of things, where one pixel more or less is right.

## `held.json`

How large the back is on the screen. The front is seen through the crystal, which makes it larger, and the back lies on
the crystal's foot, toward the reader, with no glass before it. At rest the one is as wide and as tall as the other, so
the back is a larger thing than what is on the foot, and it comes to that size as it turns.

Lengths here are the crystal's radii. `given` has `wide` and `tall`, the puzzle's squares each way over the longer of the two;
`eye`, how far the reader's eye is, which is the camera's focal length over the crystal's radius on the screen, both in the same
pixels; and `turn`, how far it is turned about the upright, in degrees: 0 is the front at rest and 180 the back.

- **The front as it is seen.** Its picture has room for only `held.shows` of the longer side, so a side's half on the foot is
  `s`, the smaller of `held.half` and `held.half × side / held.shows`. Through the glass it is
  `seen(side) = s × (lens.near - lens.far × s²)`, and on the screen `front = seen × eye / (eye + lens.deep)`. The three numbers are
  the crystal's glass, and come within two thousandths of following the light through it.
- **The back's shape** is the front's as it is seen: its sides are to each other as `seen(wide)` to `seen(tall)`. `sides` has them,
  the longer 1000, and that is what is laid out and baked. A square is a square.
- **The back at rest** is as large on the screen as the front: half its longer side is
  `rest = seen(1) × eye / (eye + lens.deep) × (eye - held.middle) / eye` on the foot, which is nearer the eye by `held.middle` than
  the point it is turned about. `back` is that on the screen, and `back` over `front` is 1 on both sides.
- **On the way** half its longer side goes from `held.half` to `rest` by `smooth(0, held.grown, -cos(turn))`: none of the way while
  the front is to the reader and until it is edge on, and all of it from about 41 degrees off square on. `smooth(a, b, v)` is
  `t² × (3 - 2t)`, where `t` is `(v - a) / (b - a)` kept to 0 to 1. `half` has both sides then. It depends on the angle and on nothing
  else, so a finger may hold it anywhere.

The corners of a square back go out over the crystal's rim. They are not cut there: the back is the nearest thing to whoever has
turned it, and is drawn over the crystal.
