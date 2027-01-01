# Hand: a handwritten letter, in bytes and as a shape

A hand is one letter as somebody wrote it: the lines their pen drew, how wide each was, and when. Every screen draws the
same shape from the same bytes. It is called a hand because in this project ink already means a letter that is not a guess.

This page is the one home of the format and of how it is drawn. `vectors/hand` holds three programs to it: this package,
`apps/ios/Sources/CrossyHand` and `apps/android/hand`. They have the same files and functions in the same order, import
nothing, and use no clock, no chance and no files. Where a vector and this page disagree, the vector is right.

| File      | Has                                                                  |
| --------- | -------------------------------------------------------------------- |
| `hand`    | what a hand is, its limits, bytes to hand and hand to bytes          |
| `text`    | the same bytes as text                                               |
| `curve`   | the smooth curve through a line's points                             |
| `outline` | the parts to fill, whole or up to a moment                           |
| `thinned` | leaving points out. In Swift only, in `Writing/`: no reader needs it |

## What it holds

A hand is 1 to 12 lines, and a line is one or more points, 64 in the whole hand. A point has:

- `x` and `y`, in squares from the top left corner of the letter's own square, y downward. A letter may reach half a
  square outside it.
- `width`, how wide the line is there, in squares.
- `time`, in seconds since the writing began. It never goes back.

Which letter it is, who wrote it and what colour it is are not in it. The square knows those, and a hand can be put right
by changing the letter and nothing here.

## The bytes

| Bytes             | Is                                       |
| ----------------- | ---------------------------------------- |
| 1                 | the version, 1                           |
| 1                 | how many lines, 1 to 12                  |
| then, for a line: |                                          |
| 1                 | how many points, 1 to 64                 |
| 4 for each point  | one whole number, its highest byte first |

A point's 32 bits, from the highest down:

| Bits | Is      | Value         | So                                                              |
| ---- | ------- | ------------- | --------------------------------------------------------------- |
| 11   | `x`     | n / 1024 - ½  | from -½ to just under 1½                                        |
| 11   | `y`     | n / 1024 - ½  | the same                                                        |
| 4    | `width` | (n + 1) / 128 | from 1/128 to 1/8                                               |
| 6    | a step  | n / 64        | seconds since the point before it, in this line or the last one |

Every value is an exact binary fraction, so a hand read from bytes is the same numbers on every machine, and writing it
again gives the same bytes.

One line, from high on the left of its square to low on the left, half a second long: `01 01 02 658b2140 66d4d160`.

**To bytes.** Each number is brought within its range and then rounded to the nearest, a half going up. Times are rounded to
64ths of a second first, and a step is the difference of two of them, so rounding does not add up. A step longer than 63/64
of a second is cut to that, and what follows keeps its own pace: a rest is shortened when a letter is played back, and
nothing else is. A hand with no lines, with an empty line or over a limit has no bytes.

**From bytes.** Anything that is not exactly the above is refused, and the letter is shown in print. These are looked for in
the order the bytes come, and the first one found is the reason:

| Reason    | When                                                           |
| --------- | -------------------------------------------------------------- |
| `version` | the first byte is not 1                                        |
| `none`    | a count of lines or of points is 0                             |
| `lines`   | more than 12 lines                                             |
| `points`  | more than 64 points, in this line and those before it together |
| `short`   | the bytes run out                                              |
| `over`    | bytes are left when the last line is read                      |
| `long`    | the text is longer than 360 characters                         |
| `text`    | it is not base64url as below                                   |

`version` comes before all the others, so a hand from a later version is told from a damaged one whatever else is in it. A
later version keeps only this from the first: its number is the first byte. It has its own limits.

A damaged byte inside a point is a point in another place, and nothing here notices. What carries a hand has to be sound.

## The longest

270 bytes: 2, then 12 lines and 64 points of 4. Each count is checked before anything is made for it, so what a reader makes
is never more than that whatever it is sent. Made-up letters come to about 60 bytes each once points are left out.

## As text

In JSON a hand is base64url (RFC 4648, section 5) with no padding: 360 characters at the longest. There is one text for a
hand. Padding, spaces, the other base64's `+` and `/`, and bits left over that are not 0 are refused. The first four
characters are read for the version, then the length is checked, then the rest is read.

## The shape

`outline` gives a list of parts, in squares. Scale them, and fill them all in one colour by the nonzero rule. A part is a
circle, or a ribbon, which is a closed shape of straight sides. Every part goes round the way the hands of a clock do on a
screen (y downward), so they may lie over each other. Add the circles that way too.

**The curve**, for each line:

1. A point is an end where it is the line's first or last, or where the line turns sharply there: where the cosine of the
   turn is under ½, which is more than 60 degrees. A point in the same place as its neighbour is not a turn.
2. Between two neighbours B and C that are both ends the line is straight: one step, to C.
3. Otherwise it is a centripetal Catmull-Rom curve from B to C, with A before B and D after C. Where B is an end A is
   2B - C, and where C is an end D is 2C - B. Its knots are 0, then each in turn the square root of the distance further on,
   and never less than 0.0001 further. It is taken by Barry and Goldman's pyramid, at equal parts of the way from B's knot to
   C's. There are as many parts as hundredths of a square from B to C, rounded down, at least 1 and at most 32.
4. Width and time go evenly from B's to C's over those parts.

**Up to a moment.** What is after the moment is left out, and the line ends on its way to the first place that is, at that
moment's share of the way. So a letter that writes itself moves evenly, a straight line too. A line that is not begun has no parts.

**The ribbon**, along the places that are left:

1. The radius at a place is half its width, or half of `least` where that is more. `least` is the thinnest a line may be
   and is the drawer's to choose: on a small square a thin line would fade.
2. A place where the one before it is, is the same place with the larger radius.
3. There is a circle at the first place. A line that is one place is that circle, so a dot is drawn.
4. The line is cut at a place where the cosine of the turn from one step to the next is under 0.8, or where the line bends
   tighter than its own radius `r`: where `2 × r² × (1 - cosine)` is more than the square of the shorter step. Without the
   second rule the inner side of a tight bend folds over, and there are holes in the ink.
5. From one cut to the next is a ribbon, and after it a circle at the cut. A ribbon goes along the line's left side and back
   along its right, left being the side of (y, -x) for a line going (x, y). Each place has one point on both, `r` away, square
   to the way the line goes there: the way of the one step at a ribbon's ends, and between two steps the sum of both.

## How near is near enough

`vectors/hand/outline.json` allows a millionth of a square, and the same parts in the same order with the same number of
points. On a square 200 points wide that is 0.0002 of a point. The finest screen shows a third of a point.

The three programs do better and give the same bits. They use 64-bit numbers and only `+`, `-`, `×`, `÷` and the square
root, each of which has one right answer, in the same order. Keep it so: a library's `hypot` or `pow` may differ in the last
bit, and a last bit can decide whether a line is cut.

## Leaving points out

A pen gives 240 points a second and a letter needs about 15. Which are left out is the writer's business: a reader draws
what it is sent. `thinned` keeps the edge of the ink within 0.005 squares of where it was, counting both how far the line
moved and how much thinner or wider it became, and rounding to the format's numbers may add 0.003. On a square 200 points
wide 0.005 is one point, and is not seen without laying one over the other. Where a hand still has more than 64 points it is
thinned further until it has not.

A writer draws what it will send, read back from its bytes, so that it sees what everybody sees.

## What a sender can do

Whoever can send a hand can draw anything in it, and nothing here knows whether it is the letter it is said to be. It cannot
make a reader keep more than 64 points, or draw more than 2016 steps. It can reach half a square into the squares round its own,
and a drawer that minds can clip it. No line is thinner than 1/128 of a square, and `least` makes it plain.
