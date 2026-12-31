---
status: proposed
---

# The desk: a puzzle being worked on, with no screen

What a press does, whether it can be done, what is said about it, where the cursor goes and what Undo
takes back are decided once, in `packages/studio-desk`. Every platform runs that program. The website
imports it. An app runs it as JavaScript and talks to it in JSON.

## What goes in, what stays

| In the desk                                                                                   | With each platform                                           |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| The open document, undo and redo, the cursor, the selected area, the word being tried         | Opening, saving, syncing, versions and publishing            |
| Typing: what a letter, Backspace, Tab and the arrows do                                       | Which key, tap or drag means which of those                  |
| Every command: its name, when it applies, why it cannot run, what it would take, what it does | Shortcuts, menus, toolbars, panels and layouts               |
| Locks, refusals and everything said at the foot of the grid                                   | Where that is drawn, and how long news stays                 |
| Theme entries in hand: lift, move, turn, put down                                             | Following the finger                                         |
| Autofill for the open puzzle, both ends of its messages, a run's story                        | The thread it runs on, fetching the word list, drawing a run |
| Writing a clue: drafts, tidying, naming an entry, warnings in words                           | The text field and its caret                                 |
| Errors and warnings, what is left in each step, what a fix costs                              | Lists and rows                                               |

Solving and the Studio type by the same rules, and a solver's page may not load the Studio. So those
rules are a package of their own, `packages/typing`, which imports the engine alone.

## Ports

The desk reads no clock, storage or network and makes up nothing. It is given `now`, `elapsed` and
`after` for time, `newId`, `newSeed`, the filler (`FillPort`), definitions, and what a person chose for
every puzzle: excluded words, ignored warnings, crude words. It says when the document changed, and its
owner saves it.

## Two ways to use it

**The website** makes one with `createDesk` and reads its parts as stores. It adds its own commands to
the same registry, and its layouts to the same Undo.

**An app** loads one file, `pnpm --filter @crossy/studio-desk bundle`, which leaves three programs behind.
It is built from source and never committed. It needs JavaScript, with `Intl`, and nothing else.

`Studio.desk(outside)` holds the open puzzle and answers at once. Everything crosses as JSON text.

- `open(json)`: a document, its undo steps, where the cursor was, and what the app was asked to keep.
- `press(json)`: anything a maker does, as `{ "do": "key", "key": "A" }` or
  `{ "do": "command", "id": "fill.accept" }`. The answer says whether anything changed, and what was
  refused.
- `read(json)`: what to draw, in parts: the puzzle, the maker's place, the entry in hand, what is said,
  autofill, words that fit, clues, review. The app names the parts it shows and the versions it has, and
  a part that has not changed is left out. Ask for `clues` and `review` only while they are on screen:
  they cost more than the rest together.
- `hear(what, text)`: what came back from outside.
- `document()` and `history()`: what to save.

`outside` is five functions of the app's: `tell(what, text)`, `now()`, `elapsed()`, `newId()` and
`newSeed()`. What it is told is a message for the filler, a timer to set, a word to look up, something to
keep on the device, a panel to show, that the puzzle is to be saved, or that there is something new to
read. `Told` and `Heard` in `src/host/desk.ts` list them.

The iPhone app is such an app: `CrossyStudioDesk` runs the file and `CrossyStudioUI` draws what it reads
(`PHONE.md`).

`Studio.filler(outside)` holds the word list and searches in short turns, so it runs away from the
screen. The app carries messages between the two and reads none of them. They are the website's own
messages to its worker.

`Studio.definitions(outside)` looks up what a word means in the files of `packages/definitions`, which the
app reads for it. It belongs beside the filler: a file is large, and a puzzle asks for dozens.

## What is said

Three kinds, and one place to say them.

| Kind        | Example                                          | Goes when                                           |
| ----------- | ------------------------------------------------ | --------------------------------------------------- |
| **Refusal** | That square is locked.                           | The next press                                      |
| **News**    | STARDUST is no longer in the grid.               | Another step is made, undone or put back            |
| **Now**     | 11 Down can't be filled. No word matches ??TL?N. | It is no longer so. Worked out each time it is read |

A refusal stands before news, and news before what is so for now. News belongs to one undo step, so its
Undo can take back that step and no other. What is in hand has a place of its own, with its buttons, and
nothing said can take that place.

## Rules every command keeps

1. No press is silent. It changes something, or something is said.
2. A command that is on changes something. One that would not is off, and says why.
3. Undo ends a search first, then takes back the last step.

A step of the cursor into the edge of the grid is not a command: the cursor stays, which is the answer.

`packages/studio-desk/src/laws.test.ts` tries every command on made-up puzzles. `vectors/studio/desk`
has scenarios that each platform's host runs too.
