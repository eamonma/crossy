---
status: normative
---

# A puzzle in the hand

Where a solved puzzle that somebody has turned in the crystal comes to rest when it is let go. What it is and why is
`design/crews/PUZZLE-IN-HAND.md`.

`rests.json` has the cases. `from` is the side that was to the reader, `turned` how far a finger has turned it from there, in
radians and more than nothing to the right, and `speed` how fast the finger goes as it lets go, in the crystal's radii a second.
`rests` is the side it comes to, and `by` the way it goes there: `back` as it came, `on` round the far side, or null where it is the
side it was at, or the back from the front, to which there is one way.

`packages/` has no reader: how a puzzle turns is each app's own. The web's is
`apps/web/src/crews/floor/tilt.test.ts`, and Android's is `FloorRoundTests` in
`apps/android/floor`, which reads it by path. Swift is to do the same. It is not in `vectors/long-player/`, whose readers fail on a file they do not know. A reader here fails on one too.
