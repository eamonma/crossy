---
status: normative
---

# Scenarios for the desk

What a maker does in an open puzzle, and what is so after (`design/studio/DESK.md`). They run on
`packages/studio-desk`, and on the file an app loads. An app's own tests run them through its host, which
is what proves the host: that it carries messages, keeps timers, and draws what it is given.

| File            | Pins                                                                        |
| --------------- | --------------------------------------------------------------------------- |
| `theme.json`    | Theme entries in hand, what placing one costs, and one that leaves the grid |
| `undo.json`     | What Undo takes back, while autofill works and beside news; where it leads  |
| `commands.json` | Commands and keys that can do nothing, and what is said then                |
| `autofill.json` | What is said of a search, of its ending, of words that fit and of fixes     |
| `clues.json`    | How far the clues are, and an entry's name put in a clue                    |

## `given`

The puzzle is drawn as in [`vectors/studio`](../README.md). Beside the drawing:

- `theme`: theme entries, added by `addTheme` once the puzzle is open.
- `words`: the filler's whole word list, with scores. Left out, the list never comes.
- Anything else is an option of `open`, such as `cursor` and `draws`.

The desk is told that the time is 2 seconds later at each press, so no two are one step. A seed is
always 1, and ids are `id-1`, `id-2` and so on. A word asked about is one nobody knows.

Once the puzzle is open the host waits, as below, before the first step.

## `script`

Steps, in order. A step has these, done in this order:

- `press`: given to `press` as it is.
- `way`: press the button with this label, beside what is said.
- `written`: read what `written` says of this, a new theme entry a maker has begun to write.
- `wait`: carry every message, and run the timers under a second, until there are no more. Without it the
  filler has not answered yet: that is how a script presses something while autofill works.
- `then`: what `read` gives now, by part. An expected object constrains the fields it lists, and a list is
  exact ([`vectors/README.md`](../../README.md)). Three are not parts:
  - `grid`: the whole grid, drawn, from `document()`.
  - `pressed`: the last answer of `press`.
  - `commands`: by id, the row `read` gives for it. `null` for a command that does not belong there.
