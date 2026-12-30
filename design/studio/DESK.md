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

**An app** calls four functions. Everything crosses as JSON text.

- `open(json)`: a document, its undo steps, where the cursor was.
- `press(json)`: anything a maker does, as `{ "do": "type", "letters": "A" }` or
  `{ "do": "command", "id": "fill.accept" }`. The answer says whether anything changed and what was said.
- `read(json)`: what to draw, in parts. A part the app has already is left out.
- `hear(json)`: what came back from outside: the filler, a definition, a timer that ran out.

The desk calls one function of the app's, `send(json)`: a message for the filler, a word to look up, a
timer to set, a panel to show, or that there is something new to read. The filler is a second program in
the same file. The app carries its messages and reads none of them.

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
