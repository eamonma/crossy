# Studio language

The words the Studio uses, in the interface, the API, the types and the docs. They are the words
crossword constructors already use. If a term is not here and not in ordinary English, do not
coin one: look up what the tools below call it and add it.

Strings live in the copy catalog (`docs/design/copy-catalog.md`), and its rules hold here too:
sentence case, no exclamation marks, no em dashes, "…" only for work under way or a button that
opens a confirmation.

## Three choices that settle most others

1. **An entry is in the grid. A word is in the word list.** 51 Down is an entry whether it is
   filled or not. MAMBO is a word that fits it. Two set phrases keep "word": word list and word
   count. Never show "slot": in code it belongs only inside the filler.
2. **Say "can be filled" and "can't be filled".** Constructors say fillable and unfillable. The
   plain form means the same and needs no explaining. It covers an entry, an area and a grid.
3. **Fill is what people do, autofill is what the Studio does.** Buttons that start the search
   say Autofill.

An entry's name is **51 Down**, or **51D** where space is tight, as in the rest of Crossy. No
hyphen.

## Glossary

"Seen in" counts how many of 11 sources use the word: ten tools and one set of constructor
guides, listed at the end. A tooltip term gets its meaning on hover, on focus and in help. The
others need nothing.

### Things

| Say                       | It means                                                                                      | Seen in | Others say                                        | Do not say              | In code                | Tooltip |
| ------------------------- | --------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------- | ----------------------- | ---------------------- | ------- |
| grid                      | The whole board of squares                                                                    | 11      | diagram                                           | board, shape            | `grid`                 |         |
| square                    | One box in the grid                                                                           | 10      | cell (6)                                          | cell, tile              | `square`               |         |
| black square              | A square with no letter, which ends an entry                                                  | 7       | block (8), black box                              | block, in the interface | `block`                |         |
| grid pattern              | Where the black squares go                                                                    | 8       | layout, template (4)                              | shape                   | `pattern`              |         |
| pattern                   | In Look: marks that come again on every black square. Nowhere else without "grid" before it   |         | texture, tile                                     | grid pattern            | `LookPattern`          |         |
| entry                     | A numbered run of squares, Across or Down, and what is in it                                  | 9       | word (10), answer (8), slot (6), light (6)        | slot, light, run        | `entry`                | yes     |
| crossing entry            | An entry that shares a square with this one                                                   | 7       | crosser, intersecting word                        | what it crosses         | `crossing`             |         |
| clue                      | The hint a solver reads                                                                       | 10      |                                                   |                         | `clue`                 |         |
| answer                    | The letters a clue leads to. Use it only when talking about a clue                            | 8       | solution                                          |                         |                        |         |
| theme entry               | An entry the puzzle is about                                                                  | 6       | theme word (3), themer (2), seed entry            | your words, own word    | `themeEntry`           | yes     |
| revealer                  | The entry that explains the theme                                                             | 1       |                                                   |                         | `revealer`             | yes     |
| word list                 | The words autofill can use                                                                    | 11      | dictionary (7)                                    | the list                | `wordList`             |         |
| score                     | How good a word is for a crossword. Higher is better                                          | 7       | rating                                            |                         | `score`                | yes     |
| minimum score             | The lowest score autofill may use                                                             | 6       | required word score, cut-off                      | floor                   | `minScore`             | yes     |
| words that fit            | Words that match an entry's letters                                                           | 9       | candidates (6), options (10), suggestions (7)     | what's left             | `candidate`            |         |
| fill                      | The letters in the grid, taken together                                                       | 11      |                                                   | the weave               | `fill`                 | yes     |
| suggestion                | A word or a black square the Studio put in the grid that you have not accepted. Shown in gray | 7       | hint, sample fill, autofilled entry               | pencil, ink             | `suggested`            |         |
| rebus                     | More than one letter in a square                                                              | 8       | multi-letter square                               |                         | `rebus`                | yes     |
| symmetry                  | The black squares match: turned halfway round, unless another kind is named                   | 9       | rotational symmetry (4)                           | mirror, twin            | `symmetry`             | yes     |
| word count                | How many entries the grid has                                                                 | 4       |                                                   | entry count             | `wordCount`            |         |
| unchecked square          | A square in only one entry                                                                    | 6       | unch, unkeyed letter                              |                         | `unchecked`            | yes     |
| draft, final              | A clue you are still writing, a clue you are done with                                        |         |                                                   | inked, let stand        |                        |         |
| error, to finish, warning | Wrong, and stops publishing. Not done yet, and stops publishing. Can be ignored               |         | Crosshare splits errors and warnings the same way | flag, note, the check   | `isWrong`              |         |
| step                      | A stage of making a puzzle: Theme, Fill, Clues, Look, Review. All are open at once            |         | mode, stage                                       | phase, mode, stage      | `StepId`, but for Look |         |
| look                      | How a puzzle is dressed, and a ready-made way to dress one                                    |         |                                                   | skin, theme             | `look`                 |         |
| board                     | In the Look step alone: one of the boards a puzzle goes through, from While solving to Solved |         |                                                   | frame, layer, slide     | `LookBoard`            |         |
| ending                    | What the board does once the puzzle is solved                                                 |         |                                                   | animation, timeline     | `ending`               |         |
| version                   | A kept copy of the puzzle as it was, to look at or go back to                                 |         |                                                   | revision, snapshot      | `version`              |         |
| room                      | Where people solve a published puzzle together, as in the rest of Crossy                      |         |                                                   | game                    | `room`                 |         |
| title                     | The puzzle's name                                                                             |         |                                                   | name                    | `title`                |         |

### Actions

| Say            | It means                                                 | Seen in | Others say                             | Do not say                |
| -------------- | -------------------------------------------------------- | ------- | -------------------------------------- | ------------------------- |
| fill           | Put letters in, by hand                                  | 11      |                                        | close, complete           |
| autofill       | Have the Studio put words in                             | 10      | quick fill (2), Magic Fill             | pencil in, run the engine |
| accept, remove | Make a suggestion yours, or take it out                  |         | accept (Crossword Compiler, Exet, Qxw) | ink, take back, audition  |
| add, remove    | Put in or take out a black square or a theme entry       |         | insert, toggle                         | lay, lift, open           |
| clear          | Empty a square, an entry or an area                      | 8       | erase (3), delete                      | lift, free, reopen        |
| lock, unlock   | Stop autofill and fixes from changing an entry           | 6       | freeze, protect                        | keep, hold                |
| exclude, allow | Stop autofill from using a word, or let it again         | 8       | reject (3), ban (1), blocklist (1)     | never use, rule out       |
| review         | Read the puzzle through before publishing                |         | review clues (Crossword Compiler)      | proof, read through       |
| publish        | Make the puzzle ready to solve and share                 | 10      |                                        | finish, let it go         |
| withdraw       | Take a published puzzle back: no new rooms on it         |         | unpublish                              | recall, retract           |
| export         | Take the puzzle out of the Studio, as a file or on paper |         | export (most), save as                 | share, convert            |
| use            | Put a version in the place of the puzzle                 |         | restore, revert                        | roll back                 |

"Check puzzle" already means "are my letters right?" when solving, so the Studio never uses it
for errors and warnings.

### States

| Say                               | Use it for                                        | Others say                            | Do not say                         |
| --------------------------------- | ------------------------------------------------- | ------------------------------------- | ---------------------------------- |
| filled, not filled, empty         | A grid or entry                                   | complete, open                        | full, whole, open                  |
| can be filled                     | A fill was found                                  | fillable, viable                      | it fills, proved, alive            |
| can't be filled                   | No fill exists with this word list and score      | unfillable (5)                        | stuck, dead end, has no word       |
| not sure yet, not checked in time | Time ran out before we knew                       | a question mark (Ingrid)              | not settled                        |
| works, might work, doesn't work   | A word, judged by whether the grid can be filled  | viable, eliminated (CrossFire), valid | passes the check, breaks something |
| hardest entry                     | The unfilled entry with the fewest words that fit | most constrained (8 use constrained)  | tightest, pinched                  |
| no clue, has a clue               | An entry                                          | missing clue                          | to write, clued                    |
| locked, excluded, suggested       | As the actions above                              |                                       | kept, never used, in pencil        |

**A symmetry in a sentence** is half-turn, left-right, top-bottom, quarter-turn or diagonal symmetry,
symmetry across the other diagonal, or no symmetry. The choices themselves are shorter: Half turn,
Left and right. When Build a grid finds none, say which symmetry it had and name one that works, if
one was found: "No grid of this size with quarter-turn symmetry can hold these theme entries. These
theme entries fit with left-right symmetry." Do not say rotational, mirror, bilateral or vertical.
When something in the grid had to stay, say so, and leave clearing it to the maker: "No grid with
half-turn symmetry can keep what you put in this grid. Clear some letters or remove a black square, then
build again."

Leave these to help pages, or do not use them: cheater square, dupe, unch, themer, crosswordese,
light, themeless, viable. Say "black square", "repeated word", "unchecked square", "theme entry".

### Clues that name entries

- **An entry's name, in a clue,** is written as print writes it: 17-Across, with the hyphen. On
  buttons and in messages it is 17 Across, as everywhere else. The button that puts one in is
  **Add entry name**.
- **The answer goes on in** another entry: an answer split over two or more. The clue at one part
  starts "With 122-Across, …". The others say "See 17-Across". Do not say linked, partner or half.
- **Star** a clue, and **take off the stars**: the asterisk at its start. A revealer calls them the
  starred clues. Do not say mark, flag or asterisk the clue.

### Panels and layouts

| Panels                                                                                                | Layouts                                                    |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Grid, Fill, To do, Statistics, Clues, Errors and warnings, Word list, Theme entries, Autofill options | Theme, Fill, Clues, Review, All fill tools, All clue tools |

CrossFire, Crosserville and Ingrid all call the panel of words Fill. The first four layouts are the
steps, in the order people work, and share one frame: where to go next on the left, the grid in the
middle, the selected entry on the right. The four share their widths, so the grid stands still from
step to step. Each says how many things it has left: "Fill, 71 left", "Fill, nothing left". Review
counts what stops the puzzle being published, by the rows of its list. A warning is not counted.

The list in Review says first whether the puzzle can be published: Ready to publish, or Not ready to
publish and how many things to do first. Then come Errors, To finish and Warnings, in that order. An
unfinished puzzle has nothing wrong in it, so a missing clue is never called an error on screen. With
no changes since it was published, the first line is Published.

The button in the top bar says where the puzzle stands, and leads to Review: Publish puzzle,
Published, or Publish the changes.

## When to have a line at all

The rule for every page of Crossy: `docs/design/copy-catalog.md`, section 5, "When to have a line at
all". Keys are in Keyboard shortcuts and beside their commands, so no line in the Studio gives one.

## Whose a square is

**Gray is the Studio's. Black is yours.** It holds for letters and for black squares alike. The Studio
fills empty squares and changes gray ones, and only you change what is yours. A gray black square that
closes a word of yours is shown as yours for as long as the word stands.

A suggested black square is drawn smaller than its square, like a tile nobody has pressed home, and grows
into it when it becomes yours. By day it is gray as well. By night a gray square would be the brightest
thing in the grid, so there its size alone says it, and on screen we say **suggestion**, not gray.

In code a black square like that is held. The word is for the code: on screen say what closes what, as
in "This black square closes 17 Across".

## Rules for messages

1. **Thing, fact, next step.** Name what the message is about, say what is true, say what to do.
   "51 Down can't be filled. No word matches ??TL?N. Change a letter in 51 Down."
2. **One message, one idea, two sentences or three.** The first sentence must make sense alone.
3. **Buttons are a verb and an object.** Autofill grid. Add black square. Lock entry. Short
   everyday buttons stay as they are: Undo, Done, Cancel, Close.
4. **Say what we know, and no more.** Say "can't" only when the search finished. If time ran out,
   say so, and never that it can't be done.
5. **Give a number only if it helps someone decide.** "12 words fit" does. "Found in 32 ms" does
   not. Use digits, not number words.
6. **Leave out how it works.** No engine, search, proof or benchmark. A help page can have them.
7. **Blame nobody and joke about nothing.** No metaphors: a reader should never have to work out
   what a road, a shelf or a pencil stands for.
8. **Every color or mark also has words.** Say "Errors", not "Red".
9. **Write a blank letter as ?.** ??TL?N, as constructors and word searches do.
10. **Read it cold.** A reading-level score does not catch bad copy. "The road. 12 stops, 1 stuck."
    scores as easy. Show the line alone to someone who has not seen the screen, and ask what it
    means and what they would do next.
11. **One place, one at a time.** What is said at the foot of the grid stands in one place: under the
    grid, or on a phone under the tabs. A new message stands where the last one stood. One that
    offers something is not lost to one that does not: it comes back. A list that opens and says a
    thing is enough; no message says it again.

### Patterns

| Case                        | Write                                                                                    | Not                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| An entry with no words      | 51 Down can't be filled. No word matches ??TL?N. Change a letter in 51 Down.             | 51-Down has no word. Its letters so far, ··TL·N, fit nothing at Good.                    |
| A grid that can't be filled | This grid can't be filled. Every entry has words that fit, but they don't work together. | No fill from here. Every slot still has words, yet they cannot all agree. Proved in 2 s. |
| Autofill ran out of time    | Autofill ran out of time with 61 of 78 entries filled. [Keep going for 20 seconds]       | Not settled in 10 s. It reached 61 of 78 words and proved nothing either way.            |
| A fix and its cost          | Clear TEMPO. 12 words would then fit 51 Down. This removes a theme entry.                | Clear TEMPO. Its E is at fault. TEMPO is one of yours.                                   |
| A warning                   | 14 Across also uses "tennis" in its clue, and crosses this entry. [Ignore warning]       | Tennis is also in 14-Across, which crosses this word. [Let it stand]                     |
| A missing clue              | 12 entries need clues                                                                    | 12 clues still to write                                                                  |
| An empty panel              | No locked entries. Lock an entry to stop autofill and fixes from changing it.            | None. Keep a word from its own panel, and no way out will offer to lift it.              |
| Progress                    | Autofilling the grid… 41 of 78 entries filled so far. [Stop autofill]                    | Filling. 41 of 78 words at best. It keeps failing at 51-Down.                            |
| Done                        | Autofill filled 34 squares. Accept the words you want to keep.                           | Pencilled in 34 squares in 230 ms. Ink what you like.                                    |
| A word being tried          | Trying MAMBO. With MAMBO here, 34 Down can't be filled. Try another word.                | MAMBO, in pencil. It leaves 34-Down no word.                                             |

A fix starts with the action, then what it fixes, then its cost. A cost names what the person
loses: a theme entry, an accepted word, a clue, a number of squares.

## Where the words come from

Read on 2026-12-21. Counts cover these pages only, so treat them as a guide to how common a word
is, not a measurement. "Word" and "light" are inflated by everyday use.

- [Crossword Compiler help](https://crossword-compiler.com/en/help/html/gridInsight.htm): "red
  indicates that no fill is possible". Also "Minimum word score", "Review Clues...", Statistics,
  Lock.
- [CrossFire manual](https://beekeeperlabs.com/crossfire/docs/index.html): "Put in black squares
  (blocks) by SHIFT-clicking". Its tabs are "Summary, Words, Fill, Clues, Lookup, and Rebus". Its
  [tutorial](https://beekeeperlabs.com/crossfire/walkthrough.html) shows "\*\*\*Unfillable Grid\*\*\*".
- [Ingrid FAQ](https://ingrid.cx/faq/): "most constrained slots (those with the fewest options)",
  "Required word score", the Fill panel.
- [Crosserville FAQ](https://www.crosserville.com/FAQ): "the constrained and unfillable slots", the
  Fill pane.
- [Crosshare source](https://github.com/crosshare-org/crosshare/tree/master/app):
  "Couldn't autofill this grid", "Jump to Most Constrained", "Some words are missing clues".
- [Phil source](https://github.com/keiranking/Phil/blob/master/index.html): "Auto-fill puzzle".
- [Exet](https://github.com/viresh-ratnakar/exet): "Accept all current autofilled entries", "Set
  fill exclusions".
- [Qxw guide](https://www.quinapalus.com/qxw-guide-20200708.pdf): Autofill, "Accept hints", "Unban
  all answers". British: cell and light for square and entry.
- [PuzzleMe help](https://amuselabs.com/docs/puzzles/crossword/magic-fill/): "Increase your
  wordlist size, lower the minimum word length, allow more black squares".
- [My Crossword Maker](https://brightsprout.com/crossword-puzzle-maker), where Crossword Hobbyist
  now leads. For teachers: words, clues and a grid, and no term of art at all.
- Guides: [Will Shortz's basic rules](https://www.cruciverb.com/index.php?action=ezportal;sa=page;p=21)
  ("black squares", "theme entries"), [Steve Weyer's course](https://communicrossings.com/constructing-crosswords-fill),
  and part 3 of The New York Times' How to Make a Crossword Puzzle, read through a mirror ("using
  software to verify the fill you have so far still works").

Not read: The New York Times' own specification page, which refuses automated reading, so its
wording comes from the guides that quote it. Crosswordr, which had no working page.
