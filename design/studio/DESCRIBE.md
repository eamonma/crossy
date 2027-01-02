---
status: proposed
---

# Describing a look

A maker says how the puzzle should look, and the board is dressed so while they watch. Then they press a
part of it, say what should change, and only that changes. This document decides where that is done, what
is sent, what is kept, what may be spent and what a model may not do. PROTOCOL.md section 12c has the
route. The decision is DESIGN.md D55.

Not built yet: all of it. It comes in parts, each behind the feature `suggest-looks`, and this list says
what is there as they land.

**This round** is the website, describing, and pointing. Ideas for a maker who has none, finding what is
wrong with a look, and a trick on exact squares can come later from the same parts. None of them has a
place kept for it in code.

## 1. What a maker meets

One field, where looks are chosen in Look. No badge, no glow, no tip. A maker who never types in it sees
nothing else of this.

- **Words with nothing described yet** dress the board: first the board people solve, then, when the words
  say what happens once it is solved, the ending.
- **Words that are only an ending** leave the board people solve as it is.
- **Words with a described look on the board** change that look.
- **Words while something is pointed at** change that part, or those squares, and nothing else.

What comes out is an ordinary look (ARCHITECTURE.md section 3.8). Its things are marked as a ready-made
look's are (`LookThing.look`), so picking another look takes them off and leaves what the maker put on.
Nothing in the document says that it was described, and every control in Look works on it.

**What the maker put there is not touched.** A change is laid only on what came with the described look and
on what is pointed at. Everything else in the document is the same bytes before and after.

**A draft is not the document.** What arrives is drawn over the board and kept beside the document. The
document changes when a board is whole, by `setLook`, so nothing half done is saved, sent to another
device or published. One ask is one step of Undo, its ending included. A change by hand while a draft is
on the board wins: the draft goes and the ask ends.

## 2. Where it runs

The maker of Slop's puzzles (`design/slop/ARCHITECTURE.md`) has the only copy of the model's key, and it
keeps that. So the browser asks the API, the API asks the maker at an address inside our own network, and
the answer comes back through both as it is written.

|                   | A row that the maker takes                                     | **An address that only our network reaches**        |
| ----------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| The first change  | waits for the maker to look, then for the browser to ask       | two short hops                                      |
| A restart         | another maker could finish, for somebody who may have moved on | the answer is cut off and the board stays as it was |
| Stopping          | a write that is seen at the next look                          | closing the request                                 |
| The maker's words | stored, then erased                                            | never stored                                        |

A person is watching for a few seconds, so what a row is good at, outliving a restart, is worth little here
and what it costs is felt each time. The session service has such an address for the same reason.

- **The address** is a second port of the maker's with no domain, as the session's is, and asks for a
  bearer of its own: `SLOP_INTERNAL_BEARER_TOKEN`, the same on both services. It is not the session's, so
  neither opens the other's door. It is compared in constant time.
- **When something is not set,** describing is closed and nothing else is. A maker with no bearer, no model
  for looks or no price for it starts, makes puzzles, and answers that it is closed. An API that has no
  address for the maker, or cannot reach it, says the same.
- **A request that is closed ends the call.** The browser's going ends the API's request, and that ends the
  call to the model. What the call cost is still written down.
- **A deploy** cuts off whoever is in the middle, on either service. Their board is as it was and their
  words are still in the field.

To be seen once it is deployed: that nothing between the browser and the API holds the lines back.

## 3. What is sent, and what is kept

**To the model:** the maker's words, the title, how many rows and columns there are, and how many squares
are black. For a change also the described look as it is, which can hold a line it ends on and squares by
their place, and what is pointed at.

**Never:** the answers, the letters in the grid, the clues, notes, or who is asking. The API has those and
sends none of them on. The maker is given an id for the ask and no account (section 4 of Slop's document
says the same of a puzzle).

So two things are settled in the browser, which has the letters. A line to end on comes as up to four, best
first, and the first that the grid can spell is used. A place such as "beside the black squares" is turned
into squares there.

**Kept, by one writer each (INV-7):**

| Row                                          | Writer | Holds                                                                                                                                                                                                |
| -------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `look_asks`, one for each ask                | API    | the ask's id, who asked, when, when it ended. It is what counts a person's asks and holds them to one at a time. The maker has no grant on it. A row goes a day after it ended, and with its account |
| `slop_calls`, one for each call to the model | maker  | the ask's id, the step (`look`, `lookEnding` or `lookChange`), the model, tokens, what it cost, how long it took, and how long until the first mark could be drawn                                   |

No words, title or look is in either, in a log, or in an error, at either service (INV-S11). The maker's
words are in the browser until they leave the page, and nowhere of ours after that.

## 4. What may be spent

The numbers and their reasons are `packages/protocol/src/slop/limits.ts`, beside Slop's.

- **Each person** has a number of asks in any 24 hours, counted back from now, and one at a time. Both are
  the API's to hold, in the transaction that writes the ask. An ask that no model was asked for does not
  count.
- **Everybody together** has a limit for a day and one for a month. Both are inside Slop's, so the most that
  can be spent in all is what it was. They stop it by themselves.
- **A puzzle goes first.** A call for a look is made only where what was spent, what the puzzles being made
  still hold, one more puzzle and the call at its most all fit. It is written down at its most before it is
  made, under the lock that asking for a puzzle takes, and corrected after (Slop's document, section 1a). So
  several looks asked for at one moment cannot take the room a puzzle needs.

A person at their limit is told when they can ask again. When everybody's is reached describing is closed,
and no answer gives a figure or the reason.

## 5. What a model may not do

Its answer is data. A reader in `packages/studio` reads it in the maker, and only what passes is sent on, so
a browser is never given a model's own text. The browser reads what it is sent with the same reader.

- **A closed set.** Six colors, each `#rrggbb`; five shapes with numbers in a range; where they repeat; how
  they move; an ending's parts in an order, with times. A name is one plain word. There is no word for code,
  markup, an address or a picture, so none can be said.
- **What does not pass is left out.** When too little is left to be what was meant, the model is asked once
  more. After that the ask has failed.
- **No large figures.** One drawing across the whole grid is seen through the open squares alone, so the
  black squares cut pieces out of it, and the model never sees what came of it. The reader has no word for
  one.
- **It can be read.** Colors by night are made by our own rule from those by day. A letter keeps 4.5 to 1 as
  over any look (PROTOCOL.md section 12). Black squares stand clear of open ones by day and by night, and a
  color that does not is moved until it does.
- **It fits.** A look stays within what a room is sent, 1,200 shapes among the rest. Marks that never move
  are drawn as one.

**What is refused** is what Slop refuses, in the same words: hatred of a group of people, anything sexual
about children, how to hurt someone; and no cruelty about a real person. Those words are in one place that
both use. To them a look adds that it draws nobody's likeness. A refusal comes as an ordinary answer, so it
is looked for first.

## 6. The model

Its name and its price are settings of the maker, `LOOK_MODEL` and `LOOK_MODEL_PRICE`, with no default in
code, as Slop's are. Low effort: in a trial it drew as well as the next level up, and sooner.

**How soon.** The aim is a first change on the board within three seconds. In the trial the first words of
an answer usually came in under a second and a half. But the model thinks before some answers, which cannot
be turned off, and then it is later: one look in fifteen, and about a quarter of endings and a third of
changes, began after three seconds. Drawing each mark as it comes helps the usual answer and not those. The
maker records the time to the first mark of each call, so that what people really wait is known.

## 7. When it fails

| What happened                             | The board                  | The field                                                  |
| ----------------------------------------- | -------------------------- | ---------------------------------------------------------- |
| Refused                                   | as it was                  | the words stay, and it says that Crossy will not draw that |
| Nothing finished in 25 seconds            | as it was                  | the words stay, and the same press asks again              |
| Cut off, offline, or a service restarted  | as it was                  | the same                                                   |
| The look was whole and its ending failed  | the look stays             | asks for the ending alone                                  |
| Something asked for that a look cannot do | the nearest to it is drawn | says what was left out                                     |

## 8. The parts

1. The protocol, the flag and this document.
2. A pattern as a thing in a look: in the document, on the board, published, and a small panel. A maker can
   put on a plain one by hand, then pick, recolor, rename and take off its parts.
3. The reader, what the model is told, and the words about refusing in one place.
4. The server: the tables, the maker's address, the route, the limits.
5. The website: the field and pointing.
6. Evals, run by hand and never in CI.
