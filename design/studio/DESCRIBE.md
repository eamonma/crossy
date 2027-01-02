---
status: proposed
---

# Describing a look

A maker types how the puzzle should look, and the board is dressed while they watch. Then they press a
part of the board and type what should change, and only that part changes. This document decides where the
work runs, what is sent and kept, what may be spent, and what a model may not do. PROTOCOL.md section 12c
has the route. DESIGN.md D55 is the decision.

Built so far: patterns, the reader and the instructions (section 8, parts 2 and 3). Section 8 lists the parts, each behind the feature `suggest-looks`.

**This round** covers the website, describing, and pointing. Three things can come later from the same
parts: ideas for a maker who has none, a check for what is wrong with a look, and a trick on exact squares.
No code is written for them now.

## 1. What a maker meets

One field, in the place where looks are chosen. No badge, no glow, no tip. A maker who never types there
sees nothing else of this feature.

- **The first words** dress the board: the board people solve, and then the ending, when the words say what
  happens after the solve.
- **Words about an ending alone** leave the board people solve unchanged.
- **More words, with a described look on the board,** change that look.
- **Words while something is pointed at** change that part, or those squares, and nothing else.

The result is an ordinary look (ARCHITECTURE.md section 3.8). Its things carry the mark that a ready-made
look's carry (`LookThing.look`), so picking another look takes them off and leaves the maker's own things in
place. Nothing in the document says that the look was described, and every control in Look works.

**The maker's own things are never changed** unless the maker points at them. A change is laid on the
described look, or on the part pointed at. Everything else in the document keeps the same bytes.

**A draft is not the document.** Marks are drawn over the board as they arrive and are held beside the
document. The document changes by `setLook`, once a board is whole. So an unfinished look is never saved,
sent to another device or published. One ask is one step of Undo, ending included. If the maker changes the
look by hand while a draft is arriving, the hand wins: the draft goes and the ask ends.

## 2. Where the call runs

The maker of Slop's puzzles (`design/slop/ARCHITECTURE.md`) has the only copy of the model's key, and keeps
the only copy. The browser asks the API, the API asks the maker at an address inside our own network, and
the answer streams back through both.

|                   | A row that the maker takes                                     | **An address that only our network reaches**     |
| ----------------- | -------------------------------------------------------------- | ------------------------------------------------ |
| The first change  | waits for the maker's next look, then for the browser's        | two short hops                                   |
| A restart         | another maker could finish, for somebody who may have moved on | the answer is cut off and the board is unchanged |
| Stopping          | a write, seen at the maker's next look                         | closing the request                              |
| The maker's words | stored, then erased                                            | never stored                                     |

Somebody is watching for a few seconds. Outliving a restart is worth little to them, and every extra second
is felt. The session service has a private address for the same reason.

- **The address** is a second port of the maker's with no domain, like the session's. Its bearer is its own,
  `SLOP_INTERNAL_BEARER_TOKEN`, the same on both services and compared in constant time. The session has a
  different bearer, so neither token opens the other service.
- **A missing setting** closes describing and nothing else. Without the bearer, the model for looks or that
  model's price, the maker still starts, makes puzzles, and answers that describing is closed. An API with no
  address for the maker, or with a maker that does not answer, says the same.
- **Closing the request ends the call.** When the browser goes, the API closes its request, and the maker
  ends the call to the model. The cost of the call is still written down.
- **A deploy** of either service cuts off an answer that is arriving. The board is unchanged and the words
  are still in the field.

One thing can be checked only in production: that no proxy between the browser and the API holds lines back.

## 3. What is sent, and what is kept

**Sent to the model:** the maker's words, the title, the number of rows, columns and black squares. A change
also sends the described look, which can hold a line for the ending and the places of colored squares, and
the part or the squares pointed at.

**Never sent:** the answers, the letters in the grid, the clues, the notes, or the account. The API sends the
maker an id for the ask and no account.

The browser has the letters, so two things are settled there. A line for the ending arrives as up to four
candidates, best first, and the browser uses the first that the grid can spell. With none, the ending has no line. A
place such as "beside the black squares" becomes a list of squares in the browser.

**Each row has one writer (INV-7):**

| Row                                          | Writer | Holds                                                                                                                                                                                                                     |
| -------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `look_asks`, one for each ask                | API    | the ask's id, the account, when the ask began and when it ended. The API counts asks here and allows one at a time. The maker has no grant on the table. A row is deleted a day after its ask ended, and with its account |
| `slop_calls`, one for each call to the model | maker  | the ask's id, the step (`look`, `lookEnding` or `lookChange`), the model, tokens, cost, duration, and the time to the first mark. No account                                                                              |

Neither row, no log and no error holds the words, the title or the look, at either service (INV-S11). The
words stay in the browser until the maker leaves the page, and we keep no copy.

## 4. What may be spent

`packages/protocol/src/slop/limits.ts` has the numbers and the reason for each, beside Slop's.

- **Each person** has a number of asks in any 24 hours, counted back from now, and one ask at a time. The API
  checks both in the transaction that writes the ask. An ask counts once a model was asked, even when the
  answer was a refusal or the maker closed the request.
- **Everybody together** has a limit for a day and a limit for a month. Both lie inside Slop's limits, so the
  ceiling for the whole service stays the same. The maker checks them before every call.
- **Puzzles come first.** A call for a look is made only when five sums fit together under Slop's limit: the
  money spent, the money that running puzzles hold, the calls for looks in hand, one more puzzle, and this
  call at its dearest. The maker writes the call down at its dearest before making the call, under the lock
  that asking for a puzzle takes, and corrects the row afterwards (Slop's document, section 1a). So several
  looks asked for at one moment cannot take the room a puzzle needs.

A person at their limit is told when they can ask again. At everybody's limit describing is closed. No answer
gives a figure or a reason.

## 5. What a model may not do

The model's answer is data. A reader in `packages/studio` reads the answer inside the maker, and only the
parts that pass are sent on. The browser reads each line again with the same reader.

- **A closed set.** Colors are `#rrggbb`. Shapes are one of five, with numbers in a range. The rest is where
  marks repeat, how marks move, and an ending's steps with their times. The reader has no form for code,
  markup, an address or a picture.
- **No sentence by the model speaks for Crossy.** What was drawn and what was left out is told in our own copy. A name,
  of a pattern or a part, is one whole word of at most 16 letters: the maker's own word, or one with no caution in
  Slop's dictionary. Anything else arrives without a name. A pattern is never named after a word of the title, and no
  two parts share a name. A thing that was left out is named only with a word that the maker typed.
- **A line for the ending is the maker's to keep.** When the maker asks for a message, the model offers up to four
  lines of letters and spaces, each at most 40 letters and 7 words. Every word is looked up as names are, and so are the
  letters of the line run together. One failure drops the line whole. Words the maker typed in quotation marks come
  first, as typed. The maker sees the line before anybody else, and can change or clear it in Look.
- **A failed part is dropped.** When too little is left to be the thing described, the maker asks the model
  once more. After a second failure the ask has failed.
- **No large figures.** One drawing across the whole grid shows only through the open squares, so black
  squares cut pieces out of the drawing, and the model never sees the damage. The reader has no form for a
  figure.
- **Letters and squares stay legible.** Our own rule makes the night colors from the day colors. A letter
  keeps a contrast of 4.5 to 1, as over any look (PROTOCOL.md section 12). Black squares stand clear of open
  squares by day and by night, and our rule moves a color that fails.
- **The look fits in a room.** A look stays inside the limits a room has, 1,200 shapes among them. Marks that
  never move are joined into one shape.

**Refusals are Slop's,** in Slop's words, kept in one place for both: hatred of a group of people, anything
sexual about children, how to hurt someone, and cruelty about a real person. Looks add one rule: no likeness
of a real person. A refusal arrives as an ordinary answer, so the maker checks for a refusal before reading
anything else.

**`now` is not trusted either.** The described look in a request comes from a client and goes to a model. The
API and the maker each read `now` with the strict reader first, and a look that does not pass is refused.

## 6. The model

The maker has two settings, `LOOK_MODEL` and `LOOK_MODEL_PRICE`. Neither has a default in code, like Slop's.
Effort is low: in a trial, low drew as well as medium and answered sooner.

**How soon.** The aim is a first change on the board within three seconds. In the trial most answers began
within a second and a half. The model thinks before some answers, and that thinking cannot be turned off: one
look in fifteen, a quarter of endings and a third of changes began later than three seconds. Drawing each
mark as it arrives speeds up the usual answer and does nothing for the slow ones. The maker records the time
to the first mark of every call, so the real wait will be known.

## 7. When an ask fails

| Cause                                      | The board            | The field                                        |
| ------------------------------------------ | -------------------- | ------------------------------------------------ |
| Refused                                    | unchanged            | keeps the words, and says Crossy won't draw them |
| Nothing finished in 25 seconds             | unchanged            | keeps the words, and the same press tries again  |
| Cut off, offline, or a service restarted   | unchanged            | the same                                         |
| The look was whole and its ending failed   | keeps the look       | offers the ending alone                          |
| The words ask for something no look can do | has the nearest look | names the words that were left out               |

## 8. The parts

1. The protocol, the flag and this document.
2. Patterns: a new kind of thing in a look, saved in the document, drawn on the board and published, with a
   small panel. A maker can add a plain pattern by hand, then pick, recolor, rename and remove its parts.
3. The reader, the instructions for the model, and the shared words about refusals. `packages/studio/src/described`
   reads a described look and lays one on a puzzle. `packages/slop/src/look` has what the model is told and turns an
   answer into a described look as it arrives. `packages/slop/src/refusing.ts` has the refusals.
4. The server: the tables, the maker's address, the route and the limits.
5. The website: the field and pointing.
6. Evals, run by hand and never in CI.
