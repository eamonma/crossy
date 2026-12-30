---
status: normative
---

# Long Player: the back of a solved puzzle

Companions: `packages/long-player/long-player.json` has every number that decides how it looks, `vectors/long-player/`
says what they come to and outranks this page, and `ARCHITECTURE.md` section 10 is the floor it is seen on.

## What it is

A solved puzzle is taken up into the crystal and turned over, and on its back is the evening, as a record: a black
glazed disc let into the porcelain, and in it one line that winds in from the edge. The line has an even length for
every square, in the order the squares were placed, in the colour of whoever placed each. It ends at a brass pin.
The label has the puzzle's name, the day and how long it took. Who was there stands round the disc, each name after a
drop of its colour, and the puzzle's number is in the corner. A mini is a single, with a large label and one turn of
the line.

It is made to be shown to somebody, so it has real names and never "You". It compares nobody: a line that changes
hands says who came when, and there is no number on it that is one person's.

**When something is not known.** The time is left off, and the day stands alone. A puzzle with no name is called by its
size, as on every other screen. A square nobody is known to have placed has no colour and no place in the order: the
line goes on past the pin for each of those, cut and never filled, as a record's last groove does. When nothing is
known all of it is that, and there is no pin.

**Who is not in the crew** is counted and not named, "1 other", last. Their squares are in the line in the colour they
wore, as they are on the front, or in the thirteenth colour where nobody remembers one, and the same drop is before the
words. Somebody of the crew who had a seat and placed nothing is named after those who did.

**Names are whole wherever they go in,** on one ring or on two. Where they do not, everyone's last word becomes an
initial, all of them and not only the long ones. Only after that is a name cut, by its width, with an ellipsis. Nobody
is said by their first word alone, and this is the one place that says anybody by an initial
(`packages/copy/src/peopleNames.test.ts` holds that).

**Nothing is small.** On a phone 393 points wide the puzzle is about 277 points across. Names, the number, the day and
the time have capitals of 8.3 to 10 points there, and a title 8.8 to 12. Only on a puzzle much narrower than it is tall is
all of it smaller (`slab.least`).

## What must match, and what may differ

One picture on every platform is what this is for. These are the same everywhere, and the vectors hold each app to them:

- where every piece of the line begins and ends, and its colour;
- which names are shortened, and where each word and drop stands;
- the lettering: no font has it. A letter is a few strokes in the numbers file, 100 high, and a cutter goes along them;
- the depth, the facing, the colour and the sheen of every point, to the tolerance in `baked.json`.

These may differ:

- **A name in another alphabet** is drawn in the phone's own face, `ownFace.size` heights large, and cut as deep as the
  rest. How wide it is is the phone's to say, so what is beside it moves.
- **The day and the time** are in the reader's own language and order. The day is the system's own short form.
- What the crystal's glass does with it. That is the floor's, and each platform's own.

**No app writes a number of this down.** The web reads the file. An app copies the file whole into its resources, with a
test that the copy is the file, as the Squares icons are held (`packages/icons`).

## How it is made

`packages/long-player` is the whole of it in TypeScript and draws with nothing but arithmetic, so that it can be put
into Swift and Kotlin function by function. It has three steps:

1. **Lay it out** (`plan.ts`): what is said and where it stands. The rules are in the vectors' README.
2. **Bake it** (`bake.ts`, on the clay of `bed.ts`): two pictures, `points` to the puzzle's longer side, four bytes to a point, the first row at
   the top.
   - _Shape_: facing right and facing up, `(b - 128) / baked.facing`; how high it stands, `b / high.times - high.under`
     thousandths; how open it lies to the sky, `b / open.times`.
   - _Coat_: red, green and blue; and sheen, 0 matt, 0.5 glazed, and from there to 1 turned on a wheel.
   - Heights add up: the disc, then what is on it, then the cuts, then the rolled edge. A cut is as round-nosed as the
     cutter: `deep × √(1 - (1 - e / half)²)`, `e` in from its edge. Strokes of one word are cut once where they cross.
   - Edges are smoothed over one point, `clamp(e × points / 1000 + 0.5)`. Corners are left square and are cut by the
     shader.
   - The brass is not in the pictures. The pin's place and radius come with them, and the shader makes metal there.
3. **Light it** (`apps/web/src/crews/floor/back/shader.ts`): one pass while the puzzle is in the hand and its back shows,
   into a picture that is then laid on the crystal's foot ("How large it is").

A shared solve is drawn from the same three on the server (`design/post-game/SHARE.md`): the record lies on the clay
and not in it, half under a slab with the finished board on it, and `light.ts` is the shader step for step on a
processor. Its test holds it to within 4 of 255 of the web's own pictures. No phone needs either.

Keep the pictures linear in every sense: no colour space on the textures, no premultiplied alpha, no mipmaps. In Metal
that is `rgba8Unorm`, in OpenGL ES `GL_RGBA8`, both filtered linearly.

## The light

The lights stand still and the puzzle turns. `light.sun`, `light.key` and `light.bar` are ways as the reader has them,
right, up and toward the reader. Make each a unit, put it into the floor's own space with the reader's three axes, and
from there into the puzzle's: right, up and out **as whoever looks at its back has them**, which is its own x turned
round, its y, and its z turned round. The way to the reader and the floor's up go the same way. The shader then works in
the puzzle's space and needs no matrix.

Colours are squared before they are lit and rooted after, as all of the floor is. By day and by night the sun, the sky
and the earth are `light.day` and `light.night`, and not the floor's own, since the puzzle is in the hand and not on the
ground.

- Its own hills throw shadows: sixteen steps toward the sun through the heights.
- The sheen is two fans. For a point `p` from the middle and the way round there `t`, a fan is `(1 - (t · h)²)` to a high
  power, where `h` is half way between the light and the eye. The narrow one is the key's and the wide one the sun's. They
  sweep as it tips, and that is what makes it a record.
- The way to the eye leans by 0.42 of a point's place, so that the light is not the same across it.

Until it is baked the back is the clay alone, level and lit the same. `hand.comes` seconds bring the rest up if the
reader is already looking.

`design/crews/long-player/` has the three cases of `baked.json` before they are laid on the crystal, each 0.98 of its picture wide, level and tipped (turned
0.35 past its back and tipped -0.15, with the floor's own lean of the eye), to lay beside a phone's.

## How large it is

The back is as wide and as tall on the screen at rest as the front is. The front is seen through the crystal, which makes it
about a sixth larger than what is on the foot, and the back has no glass before it. So the back is a larger thing, and is
drawn as one:

- **It grows as it turns.** While any of the front is to the reader nothing changes. From edge on, half its longer side goes
  from the foot's own to its size at rest by the cosine of the turn alone, and is there from about 41 degrees off square on, so
  that it keeps still while its light is played with. There is no clock in it, and a finger may stop it anywhere.
- **The size at rest is worked out** from how the crystal shows the front (`held` in the numbers, `heldHalf` in `held.ts`,
  `vectors/long-player/held.json`), for the distance the eye has on this screen. It is not a factor somebody chose, and if the crystal's
  shape changes the three numbers of its lens do too: a test on the web follows the light through the glass and holds them to it.
- **An oblong puzzle's back has the shape its front is seen in,** which is a little wider than its squares, since the front's
  picture cuts the ends of the longer side. That shape is what is laid out and baked (`sidesOf`), so nothing is stretched.
- **It is drawn over the crystal,** as a square on its foot with the picture on it, nearest of all. A square puzzle's corners
  go a little out over the rim, and are whole.

## Never a hitch

The web bakes in a worker (`baker.ts`), from the moment a puzzle leaves the floor, one at a time, and keeps the last
three on the graphics chip. A phone does the same on a queue of its own, never on the main one. Each back is two
pictures of `points × points × 4` bytes, 8 MB together for a square puzzle. Leave the pictures nowhere but on the chip.

INV-6: a back is made from who placed which square and in what order, and there is no letter of the solution in any of it.
The only letters on it are a name's, a title's and a day's.
