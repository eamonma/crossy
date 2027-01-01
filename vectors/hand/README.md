---
status: normative
---

# Hand vectors

A handwritten letter: its bytes, its text, what is refused, and the shape to fill. What each of these is, and every rule and
limit, is in `packages/hand/HAND.md` and not repeated here. `packages/hand`, the iPhone's `CrossyHand` and Android's `:hand`
read every file, and fail on one they do not know.

| File           | Pins                                                                           |
| -------------- | ------------------------------------------------------------------------------ |
| `read.json`    | bytes, text and letter, each from each of the others, exactly                  |
| `write.json`   | a letter that is not in the format's own numbers, to bytes: what rounding does |
| `refused.json` | bytes and text that are not a hand, each with its reason                       |
| `outline.json` | the parts to fill, whole, up to a moment, and with the thinnest line chosen    |

They were worked out from the rules on that page by a second program and not by any of the three. All the writing is made
up. Nobody's own handwriting is ever put here.

- `bytes` is in hexadecimal. In `write.json` it is null for a letter that has no bytes.
- `lines` is a list of lines, each a list of points, each `[x, y, width, time]`.
- `why` is one of the reasons in `HAND.md`.
- In `outline.json`, `until` is the moment in seconds, null for the whole letter, and `least` the thinnest line. A part is
  `round`, `[x, y, radius]`, or `ribbon`, its points one after the other, `[x, y, x, y, ...]`. Each number may be `within` of the
  one written. The parts, their order and how many points each has are exact.
