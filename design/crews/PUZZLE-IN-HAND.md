---
status: normative
---

# A puzzle in the hand: how it turns, tips and goes home

Companions: `ARCHITECTURE.md` section 10 is the floor, and `LONG-PLAYER.md` is what is on a puzzle's back. The iPhone does
all of this (`apps/ios/Sources/CrossyFloor/FloorHeld.swift` and `FloorHome.swift`). So does the web
(`apps/web/src/crews/floor/tilt.ts` and `home.ts`). Android still tips the older way while a puzzle is turned over, stops short
past its back, and sets it down with a spring; it is to follow.

Angles are radians. A _radius_ is the crystal's on the screen while it is in the hand. Speeds of a finger are in radii a second,
so that a throw is the same throw on every screen.

## Turned and tipped

A finger across turns a puzzle about its own upright, and a finger up or down tips it about **the reader's** level line. The
order is the rule: turned first, in its own space, and then tipped, in the reader's.

    lies = facing the reader × tipped about the level line × turned about the upright

So what is under the finger goes with it, whichever side is seen and at every angle between, and nothing changes sign halfway.
The other way about, tipped first, a puzzle that is turned over tips against the finger.

| Under a finger         | Goes                               |
| ---------------------- | ---------------------------------- |
| across, one radius     | turns 1 / 0.92                     |
| up or down, one radius | tips 1 / 1.5, and no more than 0.5 |

## Round, either way

`turn` is 0 with the front to the reader and π with the back. A turn of 2π is the front again. There is no stop past the back:
the puzzle stays with the finger all the way.

Let go, it goes to whichever side it is making for: `on = turn + 0.16 × speed`, a throw being worth that much of a second.

| It was at | It goes on to                         | Where         |
| --------- | ------------------------------------- | ------------- |
| the front | the back                              | `on > 0.8`    |
| the back  | the front, as it came                 | `on < π - 1`  |
| the back  | the front, on round                   | `on > π + 1`  |
| the front | the front, on round, in one long drag | `on > π + 1`  |
| either    | where it was                          | anything else |

- **Halfway rests nowhere.** It is always on its way to one side or the other, and goes on at the speed of the hand.
- **Within 1 of its back it comes home to that,** so that its sheen can be played with. A finger that has gone further has
  turned it over.
- **The front is the front,** whichever way it came round. On the way there `turn` is said as `turn - 2π`, which is the same
  thing, so it rests at 0 and a turn to the left takes the squares off as ever.
- **To the left of the front** the squares come off, and that is as it was: all of them by 1.05, from 0.04. Taken again before it
  has quite come to rest, a little to the left of flat, it has all its squares, and they are counted off from there.
- A press on the back brings the front round the way it came.

These hold it. The speed is in radii a second and `turned` is how far from where it was.

| From      | turned | speed | comes to rest at      |
| --------- | ------ | ----- | --------------------- |
| the front | 0.75   | 0     | the front             |
| the front | 0.85   | 0     | the back              |
| the front | 0.5    | 2     | the back              |
| the front | 0.9    | -1    | the front             |
| the back  | 0.95   | 0     | the back              |
| the back  | 1.05   | 0     | the front, on round   |
| the back  | 0.5    | 3.5   | the front, on round   |
| the back  | -1.05  | 0     | the front, as it came |
| the back  | -0.5   | -3.5  | the front, as it came |
| the back  | 1.2    | -2    | the back              |

Taken hold of while it goes on round, it is still the far side that the finger has: it does not jump, and its squares stay on.

They are `vectors/puzzle-in-hand/rests.json`. The web's test reads the file, and the iPhone's has the same ten.

## Home to the floor

One movement, by one clock. It sets off at once, from where the puzzle is and as fast as it was going, and everything about it
comes to a stand where it was before the puzzle was taken up. Nothing happens at the end.

With `s` from 0 to 1 over the time it takes, something that was at `x` and going at `v` is after `s` at

    x × (1 - 10s³ + 15s⁴ - 6s⁵)  +  v × T × (s - 6s³ + 8s⁴ - 3s⁵)  -  4x × s²(1 - s)³

which has the speed it began with at the start, and neither speed nor push at the end. The last part is what sets it off: a
thing let go does not wait.

- **How long.** 0.44 seconds down, and 0.12 more for a whole half turn, by the share of that there is to turn. Let go when it is
  not yet all the way up, the 0.44 is times the root of how far up it is, and 0.55 at the least.
- **Flat by 0.85 of that,** turned the shortest way from where it is and is going, and level. So it is flat before it is down, and
  no edge of it goes through the floor. A half turn either way is as short, and it goes back as it came.
- **Whole by 0.6 of it.** Its squares are all on, and what it had given under a press is gone.
- **It is the same thing in the glass as on the floor.** Its longer side goes evenly, as the glass round it does, from what it is
  in the hand to its own size on the floor, so the crystal can hand it back with nothing to be seen. On the way up it is the
  same. The picture in the glass comes for the puzzle on the floor over the last 0.06 of the way.
- **Its shade** comes back on the floor over the last 0.3 of the way, soft at first.
- **It touches at 0.012 of the way up,** softly, and that is when it is felt and heard. The puzzles round it do not rock.
- **Taken again on its way** it turns round there. A finger that comes down on it as it goes is enough.

**With less motion** there is no swing and no setting off: it goes down, flat and level by a spring that never passes its mark.
