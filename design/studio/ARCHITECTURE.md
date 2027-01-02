---
status: proposed
---

# The Studio: data model, versioning, API and services

Proposed 2026-12-21. Built: the document, saving to the device and the account, publishing, rooms
and versions, and puzzle files in and out, on the web. Not built: the account's copy of the maker's
own words, clue book, layouts and preferences (6.1 to 6.3), renaming or deleting a named version
in the web app, and a new puzzle from an old version (4.4).

The Studio is where people make crosswords in Crossy. This document decides how a puzzle in the
making is stored, how it changes over time, how it becomes something people solve, and which
code owns what. How the grid is drawn is a separate design; section 11 states the seam.

Words follow the Studio glossary: grid, square, block (a black square), entry, crossing, clue,
answer, fill, autofill, suggestion, word list, score, minimum score, theme entry, revealer,
symmetry, rebus. Section 16 lists the few terms this design needs that the glossary lacks.

## 1. Summary

**What is stored.** One JSON document per puzzle, saved whole, with a save counter. It holds
the squares, what the maker has written about each answer, the title and byline, and the
autofill settings. Entries, clue numbers and crossings are worked out from the squares every
time and never stored.

**The rule for clues.** A clue belongs to its answer's letters, not to a place in the grid. It
shows wherever those letters are and waits when they are not. Change TEMPO to TEMPT and the clue
steps aside; change it back next week and the clue returns. No edit to the grid can delete or
move a clue, because grid edits never touch clues at all. The answer as written (ICE CREAM for
ICECREAM) and the theme entry mark live in the same place and follow the same rule.

**Saving.** Edits apply on the device first and are kept there. The device then sends the whole
document with the save counter it started from. If another device saved meanwhile, the two sets
of changes are merged when they touch different entries. When they touch the same entry they are
never mixed: the device in hand wins and the other copy is kept as a version.

**Four kinds of version, four names.**

| Name           | What it is                                | Rule                                          |
| -------------- | ----------------------------------------- | --------------------------------------------- |
| schema version | the shape of the document format          | newer code upgrades old documents on open     |
| revision       | the save counter of one puzzle            | every save names the revision it started from |
| version        | a kept copy the maker can open or restore | never changes; restore moves forward          |
| edition        | a published copy that people solve        | never changes; a correction is a new edition  |

**Publishing.** Publishing compiles the document into the same `ServerPuzzle` that uploads
produce and stores it in today's `puzzles` table. Rooms work unchanged. A solver never receives
a solution, and the maker's letters travel only to the maker, on Studio routes, under a type the
solving code cannot hold.

**Services.** No new service. The document's rules are a pure package that the browser and the
API both run. The API gains one module and seven tables, all written by the API alone. Autofill
stays in the browser behind a port that could move to a server.

**Checked.** The core was written as a throwaway spike and attacked with property tests: random
edits, undo across a reload, two devices with offline spells and lost responses, schema
upgrades, publishing. Fifteen properties pass at 3,000 runs each. The spike changed the design
in five places (section 13).

## 2. The decisions that cost most to reverse

Ranked by the cost of changing later. Each gives the alternatives, the choice and its price.

### D1. A clue's identity is its answer's letters

_Alternatives._ (a) Clue number and direction, as .puz, ipuz and .xd store it. A block added
anywhere renumbers every later clue, so clues land on the wrong entries without a sound.
(b) First square and direction, as Phil does. A clue survives a change of length or letters, and
is deleted the moment its first square stops starting an entry. (c) The exact list of squares, as
Exet and .jpz do. Lengthen an entry by one square and its clue is discarded. (d) A stored entry
record with its own id and a rule that re-attaches records after each grid change. Every such
rule guesses in the hard cases (an entry split in two, two merged into one).
(e) The answer's letters, as Crosshare and Crossword Compiler do.

_Choice._ (e), made durable. The document holds a map from letters to an answer record: the
answer as written, its clues, its theme entry mark. An entry shows the record whose key equals
its letters exactly. Nothing is bound by position. A record also remembers where the maker last
worked on it, used only to offer it back ("This entry was TOES. Use the earlier clue?").

_Why._ Three guarantees fall out without any re-attaching code. A clue is never shown against
letters it was not written for. No grid edit can lose a clue, since grid edits do not write to
the map. A clue returns with its letters, in any place. Crossword Compiler does the same within
one editing session ("If the word is restored to the grid during the same editing session (even
to another slot in the grid!), the clue is restored as well"); here it holds forever.

_Price._ An entry that is not yet filled has no clue of its own; the Theme entries panel is
where a clue is written before its answer is in the grid. Two entries with the same letters
share one record, which is also an error every outlet rejects. A puzzle that repeats an answer on
purpose and clues it two ways needs an added field (section 14).

### D2. The saved thing is the whole document, with a revision

_Alternatives._ A log of edits with snapshots. A replicated document (Yjs or Automerge). Both
are written out and run through every scenario in section 12.

_Choice._ One row per puzzle holding the whole document and an integer revision. A save is
`PUT` with `If-Match`. The server validates the whole document on every save.

_Why._ The document is 5 to 60 KB and has one author. A whole save is smaller than one batch of
Figma's change journal, the server can check every invariant on every write, and a schema
upgrade touches one shape. A log makes every past command a format that must be replayed
forever. A replicated document merges two devices' letters inside one entry and cannot enforce a
rule that spans squares.

_Price._ History is as fine as the kept versions, not every keystroke. Each save sends the whole
document (about 8 KB compressed for a 21 by 21). Two people editing at once needs a live channel
(section 14).

### D3. Edits are key-level changes on a flat, addressable document

_Choice._ Every part of the document has an address: a square by row and column, an answer
record by its letters, a clue by its id. Any edit is a small set of `{path, before, after}`
changes. Undo, merge and compare all use that one form. Commands are named and serializable, but
only their effects are ever stored.

_Why._ It is Figma's model (a map of objects to properties, last writer wins per property) and
Linear's. It makes undo exact for free, makes a three-way merge a set operation, and is the form
a live channel would send. Because effects are stored and not commands, a command can change
meaning in a later release without breaking any saved history.

_Price._ Fields that only mean something together must be one address. The spike found this the
hard way (section 13): a letter and whether it is a suggestion are one register.

### D4. The boundary to solving is a compile step into today's `puzzles`

_Choice._ An edition is produced by one pure function, document to `ServerPuzzle`, followed by
the same domain checks and digest that vendor ingestion runs. It lands in `puzzles`. Games,
`puzzle_snapshot`, the session service and every client are untouched.

_Why._ The solving product already treats a puzzle as an immutable template. Publishing becomes
one more translator into the catalog, not a second kind of puzzle.

_Price._ The Studio can hold things a room cannot play yet (bars, given letters, grids past 25
by 25). Publishing names each one as an error; export still works.

### D5. Snapshots and editions never change; names and pointers do

_Choice._ Git's split. A snapshot row is written once. Versions are named pointers to
snapshots. An edition names the revision it was compiled from, whose snapshot an `edition` version
keeps, and points to its `puzzles` row.
Restore writes a new revision equal to an old snapshot; it never rewinds.

_Price._ Storage grows with kept versions; automatic ones are thinned (section 9).

### D6. Identities

| Thing                      | Identity                                            | Minted by                                 |
| -------------------------- | --------------------------------------------------- | ----------------------------------------- |
| puzzle (Studio)            | UUID                                                | the device, so a puzzle can start offline |
| square                     | row and column                                      | derived                                   |
| entry                      | direction and first square, within one grid pattern | derived, not stable across grid edits     |
| answer record              | its letters, A to Z and 0 to 9                      | derived from what was typed               |
| clue                       | random id, unique in the document                   | the device                                |
| snapshot, version, edition | UUID; editions also numbered 1, 2, 3 per puzzle     | the server                                |
| word list                  | id and version (a content digest)                   | the publisher of the list                 |

Nothing durable points at an entry. Comments and test-solve feedback, when they come, anchor to
a square, an answer's letters or a clue id.

### D7. What runs where

The document's rules run in the browser and in the API from one package. Autofill runs in the
browser. Nothing of the Studio is in the session service. Section 10 gives the modules.

## 3. The document

Types are TypeScript, as they would be written in `packages/protocol/src/studio/`.

```ts
/** A letter or letters in a square. Opaque: it is not assignable to string (section 5.3). */
declare const fillBrand: unique symbol;
type Fill = { readonly [fillBrand]: true };
type Letters = string; // an answer's letters: A-Z and 0-9, ASCII upper case, length >= 2
type Dir = "across" | "down";
type Place = { dir: Dir; row: number; col: number }; // an entry's first square

interface StudioDocument {
  schemaVersion: 2;
  type: "crossword"; // later: "acrostic" and others are other document types
  rules: Rules;
  grid: { rows: number; cols: number; squares: Square[] }; // row-major, like the rest of Crossy
  answers: Record<Letters, AnswerRecord>;
  meta: Meta; // published with the puzzle
  autofill: AutofillSettings;
  look?: Look; // how it is dressed (3.8); absent for a plain puzzle
  notes?: string; // the maker's private notes; never published
  kept?: KeptFile; // parts of the file it was opened from that the Studio has no use for (6.4)
}

type Square =
  | {
      kind: "block";
      suggested?: true; // the Studio put it there and the maker has not accepted it
    }
  | { kind: "void" } // not part of the grid: makes a grid that is not a rectangle
  | {
      kind: "open";
      fill?: Fill; // more than one letter is a rebus
      suggested?: true; // autofill put it there and the maker has not accepted it
      run?: number; // which autofill run placed it (autofill.runs)
      locked?: true; // autofill and fixes leave it alone
      given?: true; // shown to the solver from the start
      circle?: true;
      shade?: string; // a named shade, or "#rrggbb" kept from an imported file
      barRight?: true; // a bar between this square and the one to its right
      barBelow?: true;
    };

interface AnswerRecord {
  answer?: string; // the answer as written: "ice cream" for ICECREAM
  enumeration?: string; // only to overrule the count worked out from `answer`
  clues: Clue[]; // candidates, in the maker's order
  final?: string; // id of the clue the maker is done with
  themeEntry?: true;
  revealer?: true;
  required?: boolean; // a theme entry that must be in the grid, or one to place if it fits
  explanation?: string; // for the solver after solving; cryptics use it
  note?: string; // private
  lastEntry?: Place; // where the maker last worked on this record: for offers only
}

interface Clue {
  id: string;
  parts: CluePart[]; // styled text and references to other entries
  source: "maker" | "clueBook" | "dictionary" | "suggested" | "import";
  accepted: boolean; // true for the maker's own; otherwise set by the accept action
  from?: { name: string; version?: string; at?: string }; // which book, dictionary or service
  edited?: true; // the maker changed the text after it arrived
  difficulty?: 1 | 2 | 3;
  ignoredWarnings?: string[];
}
type CluePart =
  | { t: string; s?: ("b" | "i" | "sub" | "sup")[] } // the runs PROTOCOL.md section 12 defines
  | { ref: Place; was?: Letters; short?: true }; // "17 Across", read with today's number; short: "17"

interface Meta {
  title: string;
  byline: string;
  bylineFrom?: "file"; // still the one in the file it was opened from (6.4)
  editor?: string;
  copyright?: string;
  copyrightFrom?: "file";
  blurb?: string; // a note shown to solvers
  date?: string; // ISO date
}

interface Rules {
  preset:
    | "american"
    | "mini"
    | "themeless"
    | "britishBlocked"
    | "britishBarred"
    | "custom";
  symmetry:
    | "none"
    | "rotational"
    | "quarterTurn"
    | "leftRight"
    | "upDown"
    | "diagonal"
    | "antiDiagonal";
  minEntryLength: number; // 3 for American presets
  uncheckedAllowed: boolean; // British grids check about half the squares
  connected: boolean; // all-over interlock
  maxWordCount: number | null; // 78 for a themed 15 by 15
  enumerations: boolean; // print (3,5) after each clue
}

interface AutofillSettings {
  wordLists: WordListRef[]; // in priority order: the first list that has a word gives its score
  minScore: number;
  excluded: Letters[]; // words autofill may not use in this puzzle; sorted
  runs: Record<number, AutofillRun>; // runs that still have letters in the grid
}
type WordListRef = { id: string; version: string };
interface AutofillRun {
  at: string;
  engine: string; // name and version of the filler
  seed: number;
  wordLists: WordListRef[];
  minScore: number;
  ownWords: number; // the revision of the maker's own word edits at the time
}
```

### 3.1 Squares: what is state and what is a mark

| Field                         | Kind                        | Changes entries | Reaches the solver                              |
| ----------------------------- | --------------------------- | --------------- | ----------------------------------------------- |
| `kind` (open, block, void)    | pattern                     | yes             | yes; a void is drawn as a block in a room today |
| `barRight`, `barBelow`        | pattern                     | yes             | not playable in a room yet                      |
| `fill`                        | content                     | no              | as the solution, server-side only               |
| `suggested` on a black square | the black square's standing | no              | never                                           |
| `suggested`, `run`, `locked`  | the letter's standing       | no              | never                                           |
| `given`                       | content                     | no              | not playable in a room yet                      |
| `circle`, `shade`             | mark                        | no              | yes (`circles`, `shadedCircles`)                |

Marks are part of the puzzle, since clues refer to them ("the circled letters"). They are not
display preferences. A bar belongs to the square on its left or above it, so each bar has one
home. A block carries only whether it is a suggestion, and a void nothing. Grids run to 50 by 50; a room plays up to 25 by 25.

`fill`, `suggested`, `locked` and `given` are saved and merged as one value per square, "the
letter and its standing" (D3, section 13).

**Whose a square is.** A letter and a black square have one standing or the other: a suggestion, which
is the Studio's, or the maker's. A letter can also be locked. The document holds it and one command
guards it (`suggest`, 4.1), so neither the filler nor a screen has to know the rule (INV-S16).

Two things follow from it and are worked out each time, never stored:

- **A word of the maker's keeps its ends.** A suggested black square is **held** while it, or a partner
  of it under the symmetry, closes an entry made only of the maker's letters. It is held too while a
  partner of it is the maker's, since it could not go without leaving the pattern lopsided. Held, it
  counts as the maker's and is drawn so. Take the word out and it is a suggestion again.
  `slices.suggestedBlocks` has the ones that are not held: those are drawn gray.
- **What stands** is the maker's letters and the black squares that are theirs or held.
  `standingGrid` writes that part as rows for the filler and leaves every other square free. For an
  autofill every black square stands, since an autofill changes none; for a build the gray ones are
  free. A square outside the grid is a `#` listed in `locked`.

A lock is stored on squares. An entry is locked when all its squares are; "Lock entry" locks
each of its squares. A locked letter cannot be changed, cleared or turned into a block until it
is unlocked, and locking a suggestion accepts it.

### 3.2 Entries are derived

An entry is a run of two or more open squares, across or down, ended by a block, a void, a bar
or the edge. `entries(document)` returns each with its direction, first square, squares, number
and letters (`null` until every square is filled). Numbering is the same function the solving
side uses (`numberGrid` in `packages/engine`), so the Studio and a room cannot disagree. A single
open square with no neighbour in a direction has no entry in that direction.

### 3.3 Answers, clues and how they meet entries

Three rules, each a named invariant with a property test (section 8).

- **R1, never misplaced.** An entry shows the answer record whose key equals its letters, and no
  other. An entry that is not filled shows none.
- **R2, never lost.** Only a command the maker aims at a record or a clue changes one. No grid
  command writes to `answers`: not blocks, letters, autofill, resize or import over a grid.
- **R3, offered, not moved.** When an entry's letters have no record, the records the maker last
  worked on at that place (`lastEntry`) and the maker's clue book entries for those letters are
  offered. Taking one copies it to the new letters and leaves the original.

"Words not in the grid" is the list of records whose letters no entry spells. It holds theme
entries waiting for a place and clues for answers that were filled over. Nothing in it expires.
The maker can delete from it; nothing else can.

What happens in the cases that matter:

| Edit                                     | Result                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| A block moves and the answer shifts over | The clue is already there: same letters, new place                           |
| A letter changes                         | The record steps aside, offered at that place as "was TEMPO"                 |
| The letter changes back, any time later  | The record shows again, final clue and all                                   |
| An entry is cleared and retyped          | The same                                                                     |
| A block splits a clued entry             | Neither half spells it, so the record waits; undo or retyping brings it back |
| Autofill refills an area                 | Records for replaced answers wait; they return if the words do               |

### 3.4 The answer as written

The grid holds ICECREAM; the answer is ICE CREAM. The written form (spaces, hyphens,
apostrophes, capitals) is `AnswerRecord.answer`, stored under the letters it spells. A check
enforces that it spells exactly its key, so it can never drift from its entry. Rebus squares do
not matter: the key is the letters of the squares joined.

Where the written form comes from, in order:

1. **The maker.** Typed as a theme entry ("hot dog"), or edited on an entry. Stored.
2. **A word list that carries it.** A list line may hold a written form beside the word and its
   score, as CrossFire's lists carry punctuation. Read from the list, shown as from the list, and
   stored only when the maker accepts it or the puzzle is published.
3. **A guess.** Splitting the letters by the word list. Shown as a guess, never stored, and
   never published. THEIRS and THE IRS share letters, which is why. When a list holds two forms
   for one set of letters, both are offered and neither is taken as fact.

`answerFor(letters)` returns `{ text, from: "maker" | "wordList" | "guess" }`. What uses it:

- **Counts.** `(3,5)` and `(2-4)` are worked out from the written form. `enumeration` overrules
  it for the rare clue that needs to. With `rules.enumerations` on, publishing an answer whose
  form is a guess is an error.
- **Repeats.** The repeated-word warning compares the words of written answers, so HOT DOG and
  HOT TUB are caught as well as two identical entries. A repeat that rests on a guess is worded
  as a maybe.
- **Looking up a definition.** Definitions are files on this site, keyed by an answer's letters and
  named by its first letters, so a request never names the word (INV-S11). They carry the written
  form too, which is the fourth source: after a word list's, before a guess.
- **Import and export.** ipuz carries `answer` and `enumeration` per clue; .jpz a word's
  `solution="Big Ben"` and a clue's `format`; .xd the letters only; .puz nothing.

**What a clue says is read from its text and references,** never stored beside it, so it is the same
whoever typed it. "With 122-Across, …" says the answer goes on in 122 Across; "See 17-Across" and
nothing more says where the clue is. A star is an asterisk at the start, by the one test solving has
(DESIGN.md D26). Writing "See 17-Across" is `addClue`, and it goes only where there is no clue.
Stars are `editClue`. Each is one undo step over several answers.

### 3.5 Clues from more than one source

A record holds any number of candidate clues. Each says where it came from and whether the maker
has accepted it. A clue the maker typed is accepted from the start. A clue from the clue book, a
dictionary or a suggestion service arrives `accepted: false`, and editing it sets `edited` but
does not accept it. The final clue must be an accepted one. Publishing an entry whose clue is not
accepted is an error (`CLUE_NOT_ACCEPTED`), in every preset. The snapshot behind an edition keeps
each published clue's source, so "which clues were suggested" can be answered later.

Whether a dictionary or a language model drafts clues is undecided, and this design builds
neither. If a server call is added, it belongs to a `lookup` part of the API's Studio module
behind a `ClueSource` port, one adapter per source, with any vendor SDK confined to the adapter's
folder by a boundary rule. The call takes letters and the written answer and returns candidates.
It never reads or writes a puzzle. The browser adds what comes back with the ordinary `addClue`
command, so the document does not know the service exists. An answer from an unpublished puzzle
would leave for a third party only when the maker asks for it (section 15, question 5).

### 3.6 Presets, rules and later kinds

A preset is a named set of rule values. Creating a puzzle copies the preset's values into
`rules`, so a later change to a preset never alters an existing puzzle. Rules drive warnings,
the symmetric partner of a block, and autofill's limits. They never stop an edit. Limits differ
by outlet (78 words at the Times, 80 at Universal), which is why they are values and not code.

| Preset         | Symmetry   | Min length | Unchecked | Max words | Pattern        |
| -------------- | ---------- | ---------- | --------- | --------- | -------------- |
| american 15x15 | rotational | 3          | no        | 78        | blocks         |
| themeless      | rotational | 3          | no        | 72        | blocks         |
| mini           | none       | 2          | no        | none      | blocks         |
| britishBlocked | rotational | 3          | yes       | none      | blocks         |
| britishBarred  | rotational | 3          | some      | none      | bars, 12 by 12 |

What later kinds would need, none of it built:

- **Cryptics.** A definition mark on a run of clue text (a new style token), `explanation` and
  `enumeration` (present). A clue across several entries needs an answer record that names its
  places in order; that is a new field and a schema version.
- **Metas.** A contest answer and prompt in `meta`.
- **Two answers in one square.** An `alternatives` field on a square; rooms reject it today.
- **Acrostics.** Not a grid crossword. A second document `type`, sharing the tables, the save
  path, versions and editions.
- **Other alphabets.** A rule naming the alphabet; rooms accept A to Z and 0 to 9.

### 3.7 Stored, derived, cached

| Stored in the document   | Derived on demand                        | Cached outside it                                       |
| ------------------------ | ---------------------------------------- | ------------------------------------------------------- |
| squares, answers, meta   | entries, numbers, crossings              | list columns on the puzzle row (title, size, progress)  |
| rules, autofill settings | which record an entry shows, offers      | autofill results, in memory, keyed by grid and settings |
| private notes            | word count, repeats, errors and warnings | the clue book (section 6)                               |
|                          | the solver's puzzle, the silhouette      |                                                         |

Layout, selection, zoom and open panels are never in the document (section 6).

### 3.8 The look

A maker can dress a puzzle: how its board looks while people solve it, what it becomes once they have, and the boards
between (PROTOCOL.md section 12, "A strip of boards"). The document holds what the maker chose, and never a drawing of the
whole grid:

- **Things** are what there is to see, the lowest first: one of Crossy's drawings by its name, squares colored by
  hand, or a pattern. A drawing is made from the grid each time it is drawn, so it follows a grid that changes.
- **Boards**, two to six. People solve on the first and the puzzle ends on the last. A board says only what is different
  on it, one key for each: `river/colors`, `paint/open/3/4`, `board/dark`. A change holds until a later board changes the
  same key. So two devices that color two squares, or change two things about one drawing, merge.
- **How one becomes the next** is worked out from what is different (`look/times.ts`), unless the maker said a time or a
  way. It is written out whole at publishing, so a change of taste never changes a puzzle that is out.
- **A ready-made look** is the same things, marked as having come with it. Each can be changed, and picking another look
  takes them off and leaves what the maker put on. A board says the same of its own light, letters and line (`came`): one
  that came with a look goes with that look, and one a maker set by hand stays.

**Patterns.** A pattern is a few marks on one square, 12 by 12, that come again on every black square, or on every open
one. It is kept as those marks (`LookPattern`), and `packages/boards/src/looks/pattern.ts` lays them on the grid. The
squares are windows on one paper, so nothing breaks where two black squares meet. Marks can also follow the sides, the
corners and the edge of a group, and a square that stands alone can have marks of its own.

- **Parts.** A maker has one word for a part, such as the bars of a fence. Each color belongs to one part, by number in
  `{thing}/colors`, so a part can be recolored or taken off and the rest stays the same. By hand a maker starts with dots, for
  an account with the feature `suggest-looks`, and can name, recolor and take off parts.
- **Change.** A mark can turn, move, grow or take another color, or arrive later. `{thing}/state` says how far the change has
  gone on each board, as it does for the river.
- **Night.** The night colors are worked out from the day colors when one is chosen, and both are kept
  (`patternNight.ts`). A black square is darker than an open one by night, or has a strong color of its own. Small
  marks run together on a small phone, so a square is also judged in patches, a quarter of its side each, and gray
  marks go darker until enough patches differ from an open square.
- **Under the letters.** A pattern on the open squares is drawn pale by day, and close to the square by night, whatever
  colors the maker chose (`patternOpen.ts`). A letter can keep its 4.5 to 1 and still be slow to read when dark marks as
  wide as its strokes cross it.
- **A shape from a newer version** is kept and not drawn. A puzzle is published as the shapes that rooms already
  play, so a pattern needs nothing new of a room.

**Squares.** A colored square is known by its row and column and by whether it was open or black. A square that is made
the other, put outside the grid or cut off by a smaller one takes its color with it, and its place among the letters
that light. An older app knows no looks: it keeps one whole (INV-S15) and may change the grid under it, so a color
whose square is gone is passed over where the look is drawn, and is forgotten at the next change to the grid.

**The step.** Look stands between Clues and Review for a maker with the `studio` feature, and has the whole room and no
layout (`apps/web/src/studio/look`). It draws with what a room draws with (`apps/web/src/art`), from the strip that
`compile` makes, so the maker sees what a solver will: on the first board color on open squares is held as faint as a room
holds it, and the preview is the room's own board and ending, given what publishing would give them. The number key
that opens a step is its place in the row a maker sees, so Review's is one higher for a maker with Look.

**A line to end on** is kept as it was written and looked for in the letters each time. One that the grid cannot spell
stops publishing (`LOOK_LINE_NOT_IN_GRID`).

A document without a look is as it was before there were any. A new field needs no schema version (4.5).

## 4. Change over time

### 4.1 Commands and changes

`apply(document, command) -> document` is pure and deterministic. Ids and times arrive on the
command. Every command takes a set of squares where that makes sense, so a dragged box is one
command and one undo step. Commands use the glossary's verbs:

`fill`, `clear`, `accept`, `lock`, `unlock`, `addBlock`, `removeBlock`, `setVoid`, `setBar`,
`setCircle`, `setShade`, `setGiven`, `resize`, `suggest`, `addClue`, `editClue`,
`acceptClue`, `setFinalClue`, `removeClue`, `moveClue`, `setAnswer`, `removeAnswer`,
`addThemeEntry`, `removeThemeEntry`, `exclude`, `allow`, `setAutofill`, `setRule`, `setMeta`,
`setLook`, `setNotes`.

`setLook` takes the whole look. Every change a maker can make to one is a function of `look/edit.ts` that gives the whole
look again, and the changes stored are still key by key.

A command the document cannot take, or that changes nothing, gives the same document back.
`vectors/studio/commands.json` pins each one. Six rules it settles:

- A black square and its partners go in together or not at all, so a lock on one of them stops
  all of them. With `alone` the maker means this one square: its partners stay as they are.
- Typing over a suggestion makes the letter the maker's, even when it is the same letter. So does
  adding a black square over a suggested one, and `accept` on either.
- `suggest` is the only way the Studio puts anything in: letters and black squares, all as suggestions,
  in one step, with earlier suggestions out first where it is asked to. What is the maker's stays as it
  was (INV-S16). A black square goes in with its partners or not at all, and one that is free comes out
  with its partners, so it never leaves the pattern lopsided. With no list of black squares, as from an
  autofill, no black square changes. Every other command is the maker's own act and may change what is
  theirs.
- `removeThemeEntry` takes the record out when nothing else was written about the answer and the
  grid does not spell it. Otherwise only the mark goes.
- A final clue emptied to be typed again stays final. It counts as a missing clue until it has
  text, and no other candidate shows in its place.

**Putting a theme entry in the grid** is several commands in one step, and `placeThemeEntries` gives
them, for one that is new, one that moves, or two partners that move together. Its letters are the
maker's. The black squares that close it are suggestions, and it holds them for as long as it stands.
A move leaves the letters that a crossing theme entry has too, and takes along the black squares that
closed the old place, unless the maker drew them or something still holds them. Letters and black
squares in the way give way, since the maker does this by hand. Where the entry cannot stand it says
why and which squares are the reason, and gives no command.

**What left the grid.** `leftTheGrid(before, after)` names the theme entries that were in the grid before
a change and are not after it, whatever the change was. No tool reports for itself. On the website
`editor/departures.ts` asks it once for each act of the maker's and says the answer with Undo.

`diff(before, after)` gives the changes at these addresses:

```
grid/rows  grid/cols  grid/{field}
sq/{row}/{col}/kind          a suggested black square whole: that it is black and whose it is are one value
sq/{row}/{col}/letter        fill, suggested, run, locked, given: one value
sq/{row}/{col}/{circle|shade|barRight|barBelow}
ans/{LETTERS}/{field}        answer, final, themeEntry, ...
ans/{LETTERS}/order          the clue ids, in order
ans/{LETTERS}/clue/{id}/{field}
meta/{field}  rules/{field}  autofill/{field}
look/things  look/boards     ids, in order
look/wears                   the ready-made look
look/thing/{id}/{field}
look/board/{id}/{ms|hold}
look/board/{id}/own/{key}    one thing that is different on it
look/board/{id}/comes/{key}  how or when that happens
notes                        and any other part of the document, whole
```

### 4.2 Undo and redo

- **Scope.** One puzzle, on one device. Everything in the document can be undone: letters,
  blocks, clues, the title, rules. Layout and selection cannot, since they are not in it.
- **A step** is one command. Typing in a clue joins steps until a pause. Accepting an autofill
  of 180 squares is one step. A block and its symmetric partner are one step.
- **Form.** A step stores its changes. Undo applies them backward and checks each `before`
  first, so it cannot corrupt a document that moved under it.
- **Reload.** The history is kept on the device with the working copy and survives a reload or
  a phone dropping the tab. It is capped by size (2 MB, oldest first). It is written after a
  pause of 1.5 seconds and on leaving, not with every letter: a full history took 82 ms of the
  page's time on a slowed phone profile, against under 1 ms for the document. It is always written
  in one transaction with its document, so it is never ahead of it.
- **One key for both.** Layouts keep undo steps of their own, outside the puzzle (INV-S13), and
  the Undo key takes back whichever change came last.
- **Other devices.** When changes from another device are merged in, the history is cleared.
  Versions still hold everything. Undo of only one's own changes is left for when two people
  edit at once (section 14).
- **The server.** Undo makes a new revision like any edit. Server history only moves forward.

### 4.3 Saving and two devices

The device keeps three things for each puzzle: the **base** (the last document the server
confirmed, and its revision), the **working copy**, and the **document in flight** while a save
is unanswered.

1. Every command updates the working copy and writes it to the device's storage at once, then at
   most every 300 ms while changes keep coming. What is still unsaved as a page closes is written
   to storage that does not wait, and taken up when the puzzle next opens. If the puzzle was saved
   from somewhere else since, that save stands, what was unsaved becomes a puzzle of its own, and a
   line over the grid says so.
2. After two seconds of quiet, ten seconds of typing, or at once when the page is left, the device sends
   `PUT /studio/puzzles/{id}` with the whole working copy and `If-Match: "r{base revision}"`.
3. `200`: the sent document becomes the base.
4. `412`: another save landed first. The device fetches it ("theirs") and runs
   `merge(base, working, theirs)`.
   - **Independent edits merge.** The result is saved and the maker sees nothing.
   - **Overlapping edits clash.** The working copy is saved as the new revision and theirs is
     kept as a version, in one transaction. The maker sees one line: "This puzzle was also
     changed on another device. That copy is saved as a version." with Compare and Use the other copy.
   - **Deleted elsewhere.** A save to a puzzle in the trash is refused (`409 PUZZLE_DELETED`). The
     device keeps its copy and offers to restore the puzzle.
5. A response that never arrives is safe. The device writes down what it sends before sending it,
   and sends exactly that again until it is answered, even after a reload and even if the maker
   typed on. A write whose body equals the stored document is answered `200` (RFC 9110 section
   13.1.1 allows this for a change already applied). The device takes that as its base and saves
   the rest.
6. The base is written down only after the working copy beside it. A base that is ahead of its
   working copy would read as the maker having deleted the difference. An older one costs a
   needless merge at worst.

**A puzzle the account no longer has** (`404`, after it was there) is never created again by the
device: the account may have been deleted from another device, or the puzzle purged from the trash.
Syncing stops, the copy stays on the device for the same maker and nobody else, and the page says
so. Saving it to the account again is the maker's choice. One case is accepted: a first save that
landed, was never answered, and whose account was then deleted elsewhere is sent again, since the
device cannot tell it from one that never arrived. When an account is deleted on this device, syncing stops before the request is sent, and starts again for that account only after a fresh sign-in or an answer that the request was never accepted.

**With no base** (a create that landed unheard, then a save from another device) there is nothing to
merge from, so it is a clash.

**What counts as overlapping.** Changes both sides made identically are set aside. Then the two
sides clash if they changed the same address, if one resized the grid and the other changed any
square, or if any entry holds squares changed by both. That last test is run on four grids: the
base, each side and the merged result. The fourth catches two devices each removing one of two
neighbouring blocks, which joins their changes into one entry that neither side ever saw. A merge
therefore never puts one device's letters beside the other's in a word. Edits to clues and edits
to the grid never clash with each other, since they live at different addresses.

Four addresses hold lists, and unlike changes to those merge where the members do not depend on
each other:

- **Excluded words.** Each word on its own: excluded by either side, it is there; allowed again by
  either, it is not.
- **Candidate clues.** Both sides' new candidates are kept, after the old ones. Neither side may
  win, so the side whose clue ids sort first goes first. If one side put the candidates in another
  order and the other changed the list too, they clash.
- **Things of a look.** As candidate clues are. Boards are not such a list: each says what is different from the one
  before, so a board added on each side is a clash.
- **Autofill runs.** Each run on its own, and a run with no letters left goes. When both sides ran
  autofill, one number names two runs, so they clash.

Two more things clash. One is when a side took out an answer, a clue, or a thing or a board of the look that the other
changed.
The other is when an answer would show a different clue from the one a side just chose: an entry
shows one clue, so keeping both would hide one device's without a word. The common case is the
first clue for an answer, written on each device.

`merge` gives a document that passes every check, or a clash. It gives the same answer with its
sides swapped, so which copy wins a clash is the caller's rule and not in it.

**Offline.** Edits continue on the device. A new puzzle can be made offline because the device
mints its id. On reconnecting, steps 2 to 4 run.

**Two tabs on one device** share one working copy. A lock in the browser lets one tab edit a
puzzle at a time; the other shows it read-only with "Edit here". The tab that lets go saves
first. A tab that does not answer in 1.5 seconds loses the lock, and if it saves too, the copy that
lost is kept as a puzzle of its own.

**Whose puzzle it is.** A puzzle made signed in, with the `studio` feature, belongs to that account
and is saved there by itself. Only its maker sees it in that browser, and a copy of it is theirs
too, whoever has signed in since, even after the feature or the account's own copy is gone. The web
Studio opens for full accounts only. Any other puzzle is nobody's: one made without the feature, or
signed out while the Studio still opened that way. It is on the device, listed to every account that
opens the Studio in that browser, until a maker with the feature presses "Save to your account", and
is theirs alone from then on. Signing out deletes nothing. Whether anything is sent is decided in one
place, `apps/web/src/studio/account/session.ts`.

**What the maker reads.** The line under the title says where the last change is, and nothing until
that is known: "Saved in your account" once the account has it, even if the browser had no room;
"Saved in this browser only" when it is on the device and not in the account, for whatever reason;
"Saving…" on the way to either; "Not saved" when neither has it. Where the maker can do something
about a puzzle that is in the browser only, a line over the grid has the button: save it to the
account, sign in, restore it. Changes made offline go by themselves, so they have none. A deleted
puzzle can be restored for 30 days. A browser with no room, or none at all, says so where the maker is
looking.

**Noticing a change made elsewhere.** A conditional `GET` when the tab regains focus and every
30 seconds while open. There is no push channel.

### 4.4 Versions the maker can see

A version is a pointer to a snapshot. Kinds:

| Kind      | Made when                                                                                                                      | Kept                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| automatic | a save arrives more than ten minutes after the last automatic, clash or restore version; it records the state before that save | thinned: all for a day, hourly for a week, daily for a month, weekly after, 50 at most (below) |
| named     | the maker names the current state                                                                                              | until the maker deletes it                                                                     |
| clash     | two devices clashed                                                                                                            | until the maker deletes it; past 200 the oldest goes, since a save is never refused for it     |
| restore   | just before a restore, the state being left                                                                                    | as automatic                                                                                   |
| edition   | at each publish                                                                                                                | for the edition's life                                                                         |

- **Thinning** keeps the newest of each hour, day or week. A maker at work all day makes more than
  50, and dropping the oldest would then cost the months before for the sake of this morning. So past
  50 every span is halved until few enough are left, and only then do the oldest go. It runs in the
  transaction that adds a version, on that puzzle alone, so nothing has to go looking for old ones.
- **A name** given to a version of any kind makes it a named one.
- **Restore** writes a new revision whose content is the version's. It needs `If-Match`.
  The device saves first, restores what the account then holds, and shows it once it has it.
- **Compare** shows a version in the grid, read only, with the squares that differ now outlined and
  the clues that differ listed. It compares what a person would see: a note or a lock is no
  difference. Nothing can be typed until the puzzle is back in the grid.
- **Copy** makes a new puzzle from a version.
- **"Try another corner" three ways.** Name the starting point. Fill the corner, name it A.
  Restore the start, fill, name it B. Again for C. Compare A, B and C; restore the one to keep.
  To keep A's corner with B's centre, `merge(start, A, B)` joins them when they do not overlap.
  No branch concept is shown to the maker.

### 4.5 Schema versions

- Every stored document, snapshot and device copy carries `schemaVersion`.
- **Old to new.** A chain of pure functions, one per step, kept forever and pinned by fixture
  vectors. A document is upgraded when read and written back in the new shape at the next save.
  Snapshots are never rewritten; they upgrade each time they are opened. There are no bulk data
  migrations. SQL never reads inside the document; list queries use the columns beside it.
- **Read first, write later.** The website, the API and Slop deploy from one merge in no sure order,
  and Slop's puzzle is refused for good by an API that cannot read it. So a new schema takes two
  releases. In the first everything opens it, keeps it as it is and saves it again, and still makes
  puzzles of the old one. In the second everything writes it, once the first is live everywhere.
- **Schema 2** added suggested black squares. Every black square from before is the maker's.
- What a device remembers of the account's copy, and a save it was never answered for, are upgraded too
  when read. Left as they were, the save would be refused each time by an account that has a newer
  document (`SCHEMA_TOO_OLD`).
- **New to old.** A client that meets a schema newer than it knows does not open the puzzle for
  editing and asks for a reload. The server refuses a save whose schema is older than the stored
  one (`SCHEMA_TOO_OLD`) or newer than it knows (`SCHEMA_UNKNOWN`). The API deploys before the
  web app.
- **Fields a client does not know.** A client keeps and sends back any field it does not
  recognise, inside any record and at the top level. So a new optional field needs no schema
  version. A change an older client could damage by not understanding it, such as a new square
  kind, takes a new version. The server keeps an unknown field too: refusing the save would strand
  the maker's work, and publishing reads a fixed list of fields, so nothing unknown gets out.
- A device's own stored copy is upgraded the same way when newer code loads it. What a page of a newer
  version left unsaved is kept for the next page that can read it.

## 5. Publishing and the boundary to solving

### 5.1 From a puzzle to an edition

`POST /studio/puzzles/{id}/editions` with the revision to publish and an idempotency key. In one
transaction the API:

1. Locks the maker's publishing and the puzzle's row, checks the revision, upgrades the document to
   the latest schema, and mends text a column would refuse (a NUL, half of a surrogate pair).
2. Runs the publish checks. Errors stop it, each naming entries or squares:

   | Code                                                       | Meaning                                                  |
   | ---------------------------------------------------------- | -------------------------------------------------------- |
   | `SQUARE_EMPTY`                                             | a square has no letter                                   |
   | `SUGGESTION_NOT_ACCEPTED`                                  | a letter is still a suggestion                           |
   | `CLUE_MISSING`                                             | a filled entry has no clue                               |
   | `CLUE_NOT_ACCEPTED`                                        | an entry's clue came from elsewhere and was not accepted |
   | `CLUE_REFERENCE_MISSING`                                   | a clue names an entry that has gone                      |
   | `ANSWER_FORM_GUESSED`                                      | counts are on and a written answer is only a guess       |
   | `TITLE_MISSING`                                            | no title                                                 |
   | `NAME_FROM_FILE`                                           | the byline or the copyright line is still a file's (6.4) |
   | `NOT_PLAYABLE_BARS`, `NOT_PLAYABLE_GIVEN`, `OVERSIZE_GRID` | a room cannot play it yet                                |
   | `LOOK_LINE_NOT_IN_GRID`                                    | the line it is to end with cannot be read in its letters |
   | `LOOK_TOO_LONG`, `LOOK_TOO_MUCH`                           | the ending is over a limit every player holds it to      |

   Ingestion's `REBUS_TOO_LONG` and `UNSOLVABLE_CELL` cannot arise: check D3 keeps such letters
   out of a document. Its `DEGENERATE_GRID` can, for a grid of black squares only; step 4 catches
   it.

   Rule breaks from the preset are warnings: `NOT_SYMMETRIC`, `TOO_MANY_WORDS`,
   `ENTRY_TOO_SHORT`, `SQUARE_UNCHECKED` and `NOT_CONNECTED`. So are `REPEATED_ANSWER`,
   `REPEATED_WORD`, `THEME_ENTRY_NOT_IN_GRID` (one the maker marked required) and
   `REFERENCE_CHANGED` (a clue names an entry whose answer is another now).

3. Compiles to what an accepted upload hands to the puzzle library: a `ServerPuzzle`, its
   features, and the title and byline. `compile` is the only place a `Fill` becomes a `Solution`,
   and it throws when step 2 finds an error. It reads a fixed list of fields; private notes, clue
   sources and candidates no entry shows cannot reach the result.
   - The clue published is the one the entry shows: the final one, else the first the maker
     accepted. An entry does not need a final clue.
   - A clue's text and runs follow the run laws of PROTOCOL.md section 12. A reference becomes
     today's number in the text.
   - With counts on, the count goes at the end of the clue, unless the clue ends with it already.
     A space in the written answer is a comma, a hyphen a hyphen, and other marks count for nothing.
   - The copyright line and the note to solvers go along, as `copyright` and `note`.
   - A shaded square is one of `shadedCircles`. Its colour stays in the Studio, and so do the
     editor and the date: a room has no place for them yet.
   - The look is made into a strip of boards, and `dressPuzzle` (`apps/api/src/pictures/dressing.ts`) cuts it in two:
     what everybody is sent, and the ending, which waits with the answers (INV-6).
4. Hands that to the puzzles module (`apps/api/src/puzzles/library.ts`), which runs its domain
   checks and digest and inserts a `puzzles` row, or finds the maker's row with the same content.
   Uploads go through the same function.
5. Adds an `edition` version and the edition, and retires the previous edition's `puzzles` row, so the
   library shows one row per puzzle.

The maker then starts a room on it as on any puzzle. An identical republish creates nothing and
returns the current edition.

**A press of Publish, on the device.** What is published is what the account holds, so the device
saves first and publishes that revision. If the puzzle changes in between, by the maker's own typing
or from another device, the press comes to nothing and says so: half a word typed after it is not to
be published. The press is written down with its `Idempotency-Key` before it is sent, and asked again
with that key until there is an answer, on the next page if this one ends, and only while the maker who
pressed is the one signed in. Starting a room has no key, so a lost answer is never asked again: the
device looks for the room among the maker's own.

**Changed since you published** compares what would be published now with what was, by one hash of
`compile`'s result, so a private note is not a change. The device keeps the hash of what it published
last; another device works it out from the version kept with the edition.

**The same puzzle** is what the digest says it is: grid, letters, marks and clue text. It leaves out the
title, the byline, the copyright line, the note to solvers, the styling of clues and the look. A change to those alone is not an edition. Publishing
it brings the `puzzles` row up to date, so new rooms get the styling and the look, and every room the title.
A room that is playing keeps the look it started with.

### 5.2 Corrections, withdrawing

- **A correction is a new edition.** New rooms get it. Rooms already playing keep the edition
  they started with, because a game copies its puzzle at creation and treats it as fixed. Each
  edition records whether it changed clues only or the grid as well, so clue-only fixes could be
  sent to rooms in flight later (section 15, question 1).
- **Withdraw** marks the edition and retires its `puzzles` row: no new rooms, rooms in flight
  finish, nothing is deleted. The edition before does not come back. Publishing again, changed or not,
  is a new edition.
- **Going back** to an earlier puzzle is a new edition that points at the earlier one's row, which
  comes out of retirement.

**When a row is retired.** Two editions can share a row, in one Studio puzzle or in two. So a row is
retired only when it is no puzzle's latest edition, and one lock for each maker's publishing keeps
that answer true until it is acted on. A row the maker uploaded is never retired. The two meet by the
digest: publishing what was uploaded points at the upload, and uploading what was published makes that
row an upload from then on, retired or not. A retired row is left out of `GET /puzzles`, and
`POST /games` does not find it.

### 5.3 INV-6 for two products

INV-6 stands as written for solving: solutions never leave the server on any solving surface.
The Studio adds one statement (INV-S10): **a maker's letters go only to that maker, only on
Studio routes.** Six layers hold it, the first three at compile time:

1. **An opaque type.** `Fill` is not a string. It cannot be assigned to a `string` field, so a
   letter cannot ride out in a clue or a label by accident. Reading one takes a named function
   (`fromFill`) that only Studio code may import (the `studio-document-stays-in-the-studio`
   boundary rule).
2. **Boundaries.** dependency-cruiser forbids the session service, the solving folders of the
   web app, and the API's games, share, archive and screens modules from importing Studio
   document code (section 10).
3. **The golden.** `inv6-no-solution-leak.test.ts` is extended: no solving payload type contains
   `Fill` or `Solution`, at any depth.
4. **Grants.** The session's database role has no grant on any `studio_` table.
5. **One door.** Every Studio read goes through one repository function that takes the caller's
   id. There is no read by puzzle id alone.
6. **Silence.** No Studio request body is logged, and nothing of a puzzle goes to analytics
   (section 9.4).

**The maker in a room on their own puzzle** gets `ClientPuzzle` like everyone else. The server
makes no exception, and the room cannot ask the Studio for anything. The maker knows the answers
because they wrote them, which is a matter for the room, not the types (section 15, question 2).

### 5.4 Deleting

- **A puzzle** goes to trash for 30 days, then it, its snapshots and its versions are deleted.
  Its editions and their `puzzles` rows stay, since rooms may be playing them. They can be listed and
  withdrawn while the puzzle is in the trash and after it is gone. If a device saves the puzzle again
  under its id, the numbers go on.
- **An account.** In the deletion transaction every Studio row of that maker is deleted: puzzles,
  snapshots, versions, word edits, clue book, preferences. Published `puzzles` rows stay and
  their byline is cleared; the edition rows go. `deleteMakersWork` in `apps/api/src/studio/publishing.ts`
  is the one place that says so. A room in the middle of that puzzle plays on: it
  holds its own copy, and host succession already covers a departing host.

## 6. Around the document

### 6.1 Word lists

- **Shared lists** are files, not rows: a text file per version at an unchanging address, and a
  catalog in the repo giving each list's id, name, licence, notice, version, size and score
  scale. The first is the Collaborative Word List (MIT), 248,615 words at score 50 and up,
  767 KB as served. The notice is shown wherever the list is named.
- **The maker's own edits** are rows: a word with a score, or excluded for good, with the
  written form if they gave one. They sit above every list in priority. Each edit takes the next
  number of a per-maker counter, which is both the cursor for syncing devices and the "own words
  revision" an autofill run records.
- **Several lists** merge by priority: the first list that has a word gives its score and
  written form, as CrossFire layers dictionaries. The order and the minimum score are in the
  document, so a fill can be explained: each suggested letter names its run, and the run names
  the lists and versions, the minimum score, the seed and the engine.
- **Excluding a word** has two scopes: this puzzle (`autofill.excluded`) or always (the maker's
  own edits). Until there is an account to keep them in, the words excluded for good stay on the
  device, with the setting for crude words.
- **A maker's own large list** (uploaded, hundreds of thousands of lines) is one stored file per
  version with a metadata row, private to its owner and never shared between accounts. Not in the
  first build; the list reference already allows it.
- A line is `WORD;score` or `WORD;score;written form`, the format constructors already trade.

### 6.2 The clue book

The maker's own past clues, by answer letters: every clue published in an edition, and any the
maker saves by hand. The API adds an edition's clues at publish; the browser adds others through
its own route. Until publishing exists, the book is kept on the device and marking a clue as
final saves it. Offered under R3. A reference to another entry inside a saved clue is flattened to
text, since a number means nothing in the next puzzle.

### 6.3 Layouts and preferences

Saved layouts and Studio preferences are per person: one row, saved whole with a revision. Which
layout a puzzle was last opened in, the selection, zoom and panel sizes are kept on the device.
None of it is in the document, in a snapshot or in an edition (INV-S13). Until there is an
account to keep them with, layouts and preferences are on the device too. So are the warnings a
maker ignored in a puzzle's grid: a clue's ignored warnings are in the document, and the document has
no place for the grid's yet.

### 6.4 Import and export

Three packages and no more know a file:

- **`packages/puzzle-files`** has each format's bytes: a reader and a writer for .puz and for ipuz, and
  `PuzzleFile`, what a file says in plain terms. The API reads uploads with the same readers, so a stranger's
  bytes are checked in one place. It knows no document and no solution.
- **`packages/studio-formats`** is between a `PuzzleFile` and the document: what goes into a file for other
  people, what is the maker's alone, and the page that is printed.
- **The browser** has the files themselves. Nothing of one is sent anywhere.

**What a file is without is said before there is one.** Only a .puz file is without something a solver would
see, because the format has no place for it. Nothing of ours is put in a .puz section: what every program
does with a section it does not know is written down nowhere. An ipuz file has everything a solver sees.
Most of it has a field of the format's own. The look has not, so it is in `party.crossy:look`, a field named
in our domain as the specification asks ("Extensions"), and `volatile` says that it goes when the grid
changes. A program that does not know the field shows the plain puzzle.

| Feature                             | ipuz      | .puz                    |
| ----------------------------------- | --------- | ----------------------- |
| Rebus                               | yes       | yes, 99 different ones  |
| Circles                             | yes       | yes                     |
| Shade and its colour                | yes       | no                      |
| Bars                                | yes       | no, so there is no file |
| Void squares                        | yes       | as black squares        |
| Given letters                       | yes       | yes                     |
| Clue italics and bold               | yes       | no                      |
| Lengths of answers                  | yes       | in the clue, as printed |
| Answer as written, explanation      | yes       | no                      |
| Editor, date                        | yes       | no                      |
| The look                            | our field | no                      |
| Private notes, clues no solver sees | no        | no                      |

**What is the maker's alone is not a loss.** Private notes, and clues that are not the one an entry shows, are
kept out of files for other people on purpose, and the screen says so in other words than a loss. Crossy's own
file, `.crossy`, has the whole document.

A .puz file is of version 1.3 with Latin-1 text where that holds every word, which every program reads, and
of version 2.0 with UTF-8 where it does not.

**On paper** the Studio prints the pages a room prints (`apps/web/src/print`), and a page of answers that no
room can ask for. A PDF is what the browser's print window saves.

**Opening a file** makes a new puzzle. The reader of its kind checks the bytes, and the document that comes out
passes every check of its own (INV-S4) or the file is refused by name. The letters are the maker's and not
suggestions, and the clues are final. The rules are read off the grid, since a file says none. What the Studio has
no place for is said before the puzzle opens:

- A clue belongs to its answer's letters (D1), so a clue of an entry with an empty square has no place. It goes to
  the maker's private notes. A file with no answers at all is refused.
- An answer that is in the grid twice has one clue here. The second is a spare one.

**What an ipuz file had that the Studio does not understand** is kept in the document (`kept`): its own fields, such
as a difficulty rating; marks in squares; a picture in a clue; another program's fields. It is a stranger's data, so
it is held to 200,000 characters and twelve deep (D12), never shown, run or published (INV-S12), and written back
when an ipuz file is made again. What goes with something in the puzzle is not written back once that has changed.
The specification asks this of another program's fields, which say so themselves (`volatile`). Of the format's own
it is so of a checksum, a solve in progress, zones, and the puzzle's id and address. `was` has each field's
fingerprint at opening, to tell.

**Whose the puzzle is.** A byline and a copyright line from a file are kept, and marked as a file's (`bylineFrom`,
`copyrightFrom`). While either is, the puzzle cannot be published (`NAME_FROM_FILE`). Everything else is free. A
document cannot tell a pen name from a stranger's, nor say that two makers share a byline, so it does not try: it
asks. The mark goes when the line is changed to another, or when the maker says in Puzzle settings that they made
the puzzle, alone or with others (`ownNames`). That is their word and no proof. A name written in the Studio never has
the mark. Every file gives it, Crossy's own included, since nothing in a document says whose it was.

.jpz and .xd are not read or written.

### 6.5 Seams, not built

- **Test solves.** An edition with a `purpose` of test, not listed in the library. Feedback is
  the room's existing analysis, read back by answer letters so it survives later grid edits.
- **Comments.** Rows anchored to a square, an answer's letters or a clue id.
- **Co-makers.** A members table. Every read already passes through one function that today
  checks the owner.
- **Gallery, events, earning.** They would list editions. A puzzle's id is the lasting identity
  of a published work across its editions, and an edition row outlives the puzzle row.

## 7. The API

PROTOCOL.md section 12c owns the routes that are built: create, save, open, list, the trash, versions,
restore and editions, with their errors and limits. This section keeps the reasons, and the routes still to
come. All of them are under the core API, bearer-authenticated, full accounts only
(`FULL_ACCOUNT_REQUIRED`).

**The feature flag.** `requireFeature("studio")` guards routes that start something new. Routes
that read or save work that already exists are never guarded by it: owning the puzzle is the
entitlement. A flag service that is down for a minute must not stop anyone saving.

| Route                                   | Flag | Behaviour                                                                                                                      |
| --------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /studio/word-lists`                | no   | the shared lists' catalog                                                                                                      |
| `GET /studio/words?after={n}`           | no   | the maker's own word edits after counter `n`, with removals; `{words: [{letters, score, excluded, answer, n, removed}], next}` |
| `PUT`, `DELETE /studio/words/{letters}` | no   | set or remove one; `PUT` takes `{score?, excluded?, answer?}`                                                                  |
| `POST /studio/words/batch`              | no   | up to 1,000 edits                                                                                                              |
| `GET /studio/clues?letters=`            | no   | the clue book for those letters, or all of it, paged                                                                           |
| `PUT`, `DELETE /studio/clues/{clueId}`  | no   | save or remove a clue book entry                                                                                               |
| `GET`, `PUT /studio/preferences`        | no   | saved layouts and preferences, whole, with `ETag` and `If-Match`                                                               |

`GET /me` already reports `features`.

**Limits.** PROTOCOL.md section 12c has the request size, the counts and the rates. What one document
may hold is `LIMITS` in `packages/studio/src/letters.ts`. Still to come: own word edits 100,000; 600
word and clue writes a minute.

**Idempotency.** Create is idempotent by its id and its content. Save, restore and naming a version are
idempotent by content. Publish by its key, stored on the edition row for the edition's life. Deletes,
withdraw and word writes are idempotent by nature.

## 8. Invariants

Named `INV-Sn` so tests can cite them, as the house rule asks. "Spike" names the property that
tried to break it (section 13).

| Name    | Statement                                                                                                                                              | Tested by                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| INV-S1  | An entry shows only the answer record keyed by its exact letters; an unfilled entry shows none                                                         | property; spike P3, P3b                                              |
| INV-S2  | No grid command changes `answers`                                                                                                                      | property; spike P2                                                   |
| INV-S3  | Entries, numbers and crossings are derived and never stored; Studio numbering equals the engine's                                                      | vectors `studio/derive`; spike P10                                   |
| INV-S4  | Every command returns a document that passes every check, and is pure and deterministic                                                                | vectors `studio/commands`; spike P1                                  |
| INV-S5  | Undo then redo returns the same bytes, including after a reload                                                                                        | property; spike P5                                                   |
| INV-S6  | Every save is conditional. A save either becomes the head, or is merged into it whole, or its rival is kept as a version                               | model test of the save path; spike P7                                |
| INV-S7  | A merge never leaves one entry holding changes from two devices, and equals doing both sides' edits in turn when their order does not matter           | property; vectors `studio/merge`; spike P6a to P6d                   |
| INV-S8  | Snapshots and editions are never updated                                                                                                               | grants: insert, select, delete only; integration test                |
| INV-S9  | Every schema version upgrades to the latest with letters, blocks, clues and marks intact; an older client never writes over a newer document           | fixture vectors `studio/migrate`; spike P8                           |
| INV-S10 | A maker's letters reach only that maker, on Studio routes; no solving payload type contains `Fill`                                                     | type golden; boundary rules; grants; owner-scope integration test    |
| INV-S11 | Nothing of a puzzle that is not published reaches logs or analytics                                                                                    | log and event allow-list tests                                       |
| INV-S12 | A suggested letter or an unaccepted clue is never published                                                                                            | property; vectors `studio/publish`; spike P10                        |
| INV-S13 | Layout and preferences are never in a document, a snapshot or an edition                                                                               | the document's type has no such field; publishing reads a fixed list |
| INV-S14 | A written answer spells exactly the letters it is stored under                                                                                         | check D6; spike P11                                                  |
| INV-S15 | A field a client does not know survives its edits                                                                                                      | property; spike P9                                                   |
| INV-S16 | Nothing the Studio puts in or takes out changes a square that is the maker's: their letters, their black squares, those that are held, and locks (3.1) | property; vectors `studio/commands`, `studio/derive`                 |

**INV-S12 and Slop.** In the Studio a person accepts. A puzzle Slop makes (`design/slop/ARCHITECTURE.md`) is accepted by Slop's own checks before `compile` sees it, and `puzzles.made_by` says so for good.

The document checks behind INV-S4 (`validate`), run by the server on every save: grid size and length (D1);
a void carries only its kind, and a block that and whether it is a suggestion (D2); a fill is 1 to 10 letters of the alphabet, and
suggested, locked and given need a fill (D3); a run names an existing autofill run (D4); a bar
has an open square on both sides (D5); an answer key is valid letters and its written form spells
it (D6); clue ids are unique, a final clue exists and is accepted, a maker's clue is accepted
(D7); clue parts follow run laws 3 to 5 of PROTOCOL.md section 12 (D8), while the space laws wait
for publishing, so a space just typed is kept; lists are sorted and unique, no record is empty (D9); sizes are within limits (D10). A look has two to six boards, ids for its things, and values its keys can have (D11). What is kept of a file is within its limit and no deeper than it can be read (D12).

## 9. Tables and operations

Seven tables, all written by the API alone (INV-7). The session role gets no grant on any of
them, and neither has `authenticated`. Row-level security is deny-all, as on every other table. Every migration is a pure
addition. `puzzles` gains one nullable column, `retired_at`, written at publish and withdraw and
left out of `GET /puzzles`.

### 9.1 Tables

**`studio_puzzles`**: the working copy. One row per puzzle.

| Column                     | Type                                         | Notes                                                                                            |
| -------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `puzzle_id`                | uuid, primary key                            | minted by the device                                                                             |
| `owner_id`                 | uuid not null, references `users`, no action |                                                                                                  |
| `revision`                 | integer not null, check >= 1                 | plus one on every accepted save                                                                  |
| `schema_version`           | integer not null                             |                                                                                                  |
| `document`                 | json not null                                | the whole document; `jsonb` refuses a NUL or half a surrogate pair, and no query looks inside it |
| `document_bytes`           | integer not null                             | size of the canonical JSON                                                                       |
| `digest`                   | text not null                                | sha256 of the canonical JSON; server-only                                                        |
| `title`                    | text not null                                | list column, copied from the document                                                            |
| `preset`                   | text not null                                | list column                                                                                      |
| `rows`, `cols`             | smallint not null                            | list columns                                                                                     |
| `progress`                 | jsonb not null                               | `{squares, filled, entries, clued}`; no letters                                                  |
| `picture`                  | text not null                                | one character a square: `#` a block, `_` a void, `o` with a letter, `.` without                  |
| `checkpoint_at`            | timestamptz not null                         | when the last automatic version was taken, or the puzzle was made                                |
| `created_at`, `updated_at` | timestamptz not null                         | the API's clock                                                                                  |
| `deleted_at`               | timestamptz                                  | set while in trash                                                                               |

Indexes: `(owner_id, updated_at, puzzle_id)` for the list, the trash, the count and an account's
deletion; `(deleted_at) where deleted_at is not null` for the purge. Grants to `crossy_api`: select,
insert, delete, and update by column, never the id, the owner or `created_at`.

**`studio_snapshots`**: unchanging copies.

| Column           | Type                                                | Notes                                                         |
| ---------------- | --------------------------------------------------- | ------------------------------------------------------------- |
| `snapshot_id`    | uuid, primary key                                   |                                                               |
| `puzzle_id`      | uuid not null, references `studio_puzzles`, cascade |                                                               |
| `owner_id`       | uuid not null                                       | for owner-scoped reads                                        |
| `schema_version` | integer not null                                    |                                                               |
| `document`       | json not null                                       |                                                               |
| `digest`         | text not null                                       | `unique (puzzle_id, digest)`: the same content is stored once |
| `progress`       | jsonb not null                                      | copied from the puzzle's row, for the list of versions        |
| `created_at`     | timestamptz not null                                |                                                               |

Grants: select, insert, delete. No update (INV-S8). A snapshot goes when the last version that
points at it does. A parent, to draw a tree from, is a column to add when something draws one.

**`studio_versions`**: pointers to snapshots.
`version_id` uuid primary key; `puzzle_id` uuid not null, cascade; `owner_id` uuid not null;
`snapshot_id` uuid not null references `studio_snapshots`; `kind` text check in (`automatic`,
`named`, `clash`, `restore`, `edition`); `name` text, set exactly when the
kind is `named`; `revision` integer not null, here and not on the snapshot, because the same content
can be at several revisions; `created_at`. Indexes `(puzzle_id, created_at, version_id)` and
`(snapshot_id)`. Grants: select, insert, delete, and update of `kind` and `name` alone.

**`studio_editions`**: published copies.
`owner_id` uuid not null references `users`, no action; `puzzle_id` uuid not null, no foreign key,
because an edition outlives its puzzle; `number` integer; primary key
`(owner_id, puzzle_id, number)`; `catalog_puzzle_id` uuid not null references `puzzles`, restrict, not
unique, because editions with the same content share a row; `change` text check in (`first`, `none`,
`clues`, `grid`); `revision` integer not null, which with `puzzle_id` finds the `edition` version and
its snapshot; `idempotency_key` uuid not null, `unique (owner_id, idempotency_key)`; `published_at`;
`withdrawn_at`. Index `(catalog_puzzle_id)`. Grants: select, insert, update (`withdrawn_at` only),
delete. A `purpose`, for test solves, is a column to add with them.

**`studio_words`**: the maker's own word edits.
`owner_id` uuid; `letters` text check `^[A-Z0-9]{2,50}$`; primary key `(owner_id, letters)`;
`score` smallint check 0 to 100; `excluded` boolean not null default false; `answer` text;
`n` bigint not null, the per-maker counter; `removed` boolean not null default false;
`updated_at`. Index `(owner_id, n)`.

**`studio_clues`**: the clue book.
`clue_id` uuid primary key; `owner_id` uuid not null; `letters` text not null; `text` text not
null, at most 1,000; `parts` jsonb; `from_puzzle` uuid; `from_edition` integer; `created_at`;
`unique (owner_id, letters, text)`. Index `(owner_id, letters)`.

**`studio_makers`**: one row per maker.
`owner_id` uuid primary key references `users`; `preferences` jsonb not null;
`preferences_revision` integer not null; `words_n` bigint not null default 0;
`created_at`, `updated_at`.

### 9.2 Queries

| Query                   | Statement shape                                                                                                                                                                                                                            | Index                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| List my puzzles         | `where owner_id = $1 and deleted_at is null order by updated_at desc limit 51`, list columns only                                                                                                                                          | the list index             |
| Open one                | `where puzzle_id = $1 and owner_id = $2`                                                                                                                                                                                                   | primary key                |
| Save                    | `select ... where puzzle_id = $1 and owner_id = $2 for update`, then the pure `decideSave` answers 404, 409, 412, "already applied" or write, then the `update`; the row lock puts writes to one puzzle in order                           | primary key                |
| Versions of one         | `where puzzle_id = $1 and owner_id = $2 order by created_at desc`                                                                                                                                                                          | versions index             |
| Publish                 | one transaction: lock the maker's publishing (an advisory lock), then the puzzle row; insert the `puzzles` row or find it by the digest index; insert version and edition; retire the previous `puzzles` row unless it is a latest edition | primary keys, digest index |
| Sync my words           | `where owner_id = $1 and n > $2 order by n limit 1000`                                                                                                                                                                                     | `(owner_id, n)`            |
| Clue book for an answer | `where owner_id = $1 and letters = $2`                                                                                                                                                                                                     | `(owner_id, letters)`      |

The document column is read and written whole. No query looks inside it.

### 9.3 Sizes

Assumed: a maker keeps 8 puzzles; a document averages 15 KB as JSON and about 5 KB stored, since
Postgres compresses it; 12 kept versions per puzzle; 40% of puzzles are published, 1.5 editions
each; 150 word edits and 300 clue book rows per maker. These are judgments, not measurements.

| Table              | Rows at 10 makers | at 1,000 | at 100,000  | Size at 100,000                |
| ------------------ | ----------------- | -------- | ----------- | ------------------------------ |
| `studio_puzzles`   | 80                | 8,000    | 800,000     | 4.5 GB                         |
| `studio_snapshots` | 960               | 96,000   | 9.6 million | 48 GB                          |
| `studio_versions`  | 960               | 96,000   | 9.6 million | 1.5 GB                         |
| `studio_editions`  | 48                | 4,800    | 480,000     | 0.1 GB, plus 4 GB in `puzzles` |
| `studio_words`     | 1,500             | 150,000  | 15 million  | 1.4 GB                         |
| `studio_clues`     | 3,000             | 300,000  | 30 million  | 4.5 GB                         |
| `studio_makers`    | 10                | 1,000    | 100,000     | 0.2 GB                         |

Total: under 10 MB, about 650 MB, about 64 GB. Snapshots are three quarters of it and are
unchanging, so they can move to object storage by key without a change to any caller. Write
load: a maker at work saves about 12 times a minute. With 2% of 100,000 makers at work that is
400 saves a second and about 2 MB a second of new row data. That is the point to send changes
instead of whole documents; the save contract already allows it (section 14).

### 9.4 Operating it

- **Migrations.** Drizzle, SQL in the repo, applied by CI. All additions. Grants in the same
  migration as the table.
- **Recovering a lost puzzle**, nearest first: undo on the device; the device's stored working
  copy, which saves itself on the next visit; versions; trash for 30 days; then the database's
  point-in-time restore into a side database, from which one row is copied back. The last is an
  owner-run step.
- **Jobs.** Purge trash after 30 days, with the versions. It runs in each API instance every hour
  and is safe to run twice or on two at once.
- **Observability.** Per route: counts, status, duration, document bytes, schema version. Per
  save: merged, clash or plain. Publish errors by code. Version and snapshot counts per puzzle as
  a gauge.
- **Privacy (INV-S11).** A puzzle that is not published is private work. No Studio request or
  response body is logged. Validation problems are logged as codes and counts. Analytics events
  for the Studio carry ids, counts and codes only, never a title, a word, a clue or a grid, and
  they are added to ANALYTICS.md before they ship. The Studio's whole page is `ph-no-capture`,
  since answers show in panels as well as the grid.

## 10. Services and modules

**In the browser:** the document and its commands, undo, the working copy and its storage,
merge, import and export, and autofill in a worker. **In the API:** saving with its checks,
versions, publishing, word edits, the clue book, preferences. **In the session service:**
nothing. **A new service:** none.

**Autofill and what would move it.** The filler runs in a web worker today. Either of these would
move it to a server: open grids need minutes on many cores; a licensed list may not be sent to
browsers. (Memory is no longer a reason: the word index takes about 12 MB, because the words are
kept as bytes and not as strings.) It would then be a worker service of its own, because a
60-second search must not share a process with request handling. The port is written so nothing
else changes:

```ts
interface FillPort {
  /** Download and index the word list, saying how much of it has come, 0 to 1. */
  ready(heard?: (share: number) => void): Promise<void>;
  /** Counts and possible letters per entry and square; names the entry at fault if none fit. */
  survey(req: FillRequest): Promise<Survey>;
  /** Words that fit one entry, each tried against the rest of the grid. A word may be reported
   * again when a longer look settles it: the later report replaces the earlier. */
  candidates(
    req: FillRequest & { entry: Place; limit: number; proveMs?: number },
  ): AsyncIterable<Candidate>;
  /** A fill of the grid or of the given squares. Yields progress, then a result. */
  autofill(
    req: FillRequest & {
      squares?: number[];
      budgetMs: number;
      seed: number;
      trace?: boolean;
    },
  ): AsyncIterable<FillProgress | FillResult>;
  /** Go on with the last autofill, from where it ran out of time or was stopped. */
  resume(
    requestId: string,
    budgetMs: number,
  ): AsyncIterable<FillProgress | FillResult>;
  /** Changes that would let a stuck grid be filled, each tried first. */
  suggestFixes(req: FixesRequest): AsyncIterable<SuggestedFix>;
  /** A whole grid around the squares that are fixed and the theme entries still to place: their
   * places, the black squares and every other word. */
  buildAround(
    req: BuildAroundRequest,
  ): AsyncIterable<BuildProgress | BuildResult>;
  /** Look through the word list itself: ? for any letter, * for any number of them. */
  findWords(req: WordsRequest): Promise<FoundWords>;
  /** Each word's score, or null when the list lacks it. */
  scores(words: string[]): Promise<(number | null)[]>;
  /** One step of a run that is over: the words that were left, and why a word failed. */
  explainStep(req: StepRequest): Promise<StepAnswer>;
  /** Stop. A search ends with a result of "stopped" that keeps what it had. */
  cancel(requestId: string): void;
}
interface FillRequest {
  requestId: string;
  pattern: string[]; // rows of ".", "#" and letters: the filler knows no document types
  rebus?: [square: number, letters: string][]; // squares holding more than one letter
  locked: number[];
  wordLists: WordListRef[];
  minScore: number;
  excluded: string[];
  crude?: boolean; // crude words may be used
  ownWords: number;
}
```

A void is written "#". List it in `locked` when asking for fixes, so that none offers to remove it.

**One session for each open puzzle.** Screens do not call the port. The session
(`packages/studio-desk/src/contracts/autofill.ts`) asks every question for one puzzle: it surveys the
grid as it changes, runs one search at a time, and puts the result in the puzzle as one undo step.
A search that ends with a full grid can be drawn before the puzzle has it. Its letters then wait,
and go in by themselves before an edit, another run, or the page closing, so they are never lost
and never replace what the maker typed. Changing the grid while a search runs ends the search,
since its answer would be for a grid that has gone.

**A build keeps what is the maker's.** The request has the grid in the rows autofill takes: a letter or
"#" in it is fixed, and "." may become either. Every state of the search starts from the fixed squares
(`Board` in `packages/fill/src/pattern.ts`), so none is ever changed. The filler does not know whose they
are or that some are theme entries: `themeEntries` is only the words it is to find places for, and
`places` answers for those. Black squares that symmetry needs opposite fixed ones are added, and the
limit on black squares is never under what the fixed ones need. A fixed word may be one the word list
lacks once a "#" or the edge is at both its ends, which is for the caller to see to. `open` lists free squares that may have any letter but may not be
black.

What is fixed is what stands (3.1): `buildRequest` sends `standingGrid` with the gray black squares free.
It adds two things. A theme entry typed where nothing closes it yet has its ends written in, or the
filler would take it for the start of a longer word. Circled and shaded squares are `open`, since a black
square would wipe the mark. A theme entry that does not stand whole is one to find a place for. One that
stands twice stays twice, and then there is no grid, since no word may be in one twice.

The result goes in as one `suggest`: black squares, letters, and the theme entries it found places for,
since the Studio chose those places. A second build is therefore free to choose others, until the maker
accepts one. An autofill after a build leaves suggested theme entries alone, as it could not put one back.

When there is no grid, `blockedBy` names what is proved to leave none: the fixed black squares alone, or
all the fixed squares together, with no theme entry to place. It is left out when neither is proved.

**A grid is built in every symmetry the Studio has.** The filler works out a black square's partners
for itself, since it knows no document types, and a test holds its rule to `partnersOf`. Each symmetry
pairs theme entries its own way: a half turn puts two of one length opposite each other; left and
right alike puts one in the middle of its row, or two in one row or in matching columns; top and
bottom alike puts one above the other; a diagonal pairs an Across with a Down; a quarter turn takes
four, two each way. Some theme entries fit one symmetry and not another. The request names the
others to look at, and the result says which one holds the theme entries when the puzzle's own
does not (`otherSymmetries`, `fitsWith`). The half turn and none give the grid they always gave for a
seed; the rest are tuned apart from them (`PACES` in `build.ts`).

**What a search says about itself.** `trace` asks for a record of what the search did, sent in
batches with each progress: every step of an autofill (`packages/fill/src/trace.ts`), and for a
build the states it held (`buildTrace.ts`). It is off by default, never changes a decision, costs a
few percent, and is plain numbers, so a run can be drawn live or kept and played again. A drawing
must be made from the trace and claim no more than it holds.

**Why a step went as it did** is worked out when someone asks, and nothing is recorded for it.
`explainStep` (`packages/fill/src/step.ts`) is given what the trace says was decided by then: the
words put in and the words ruled out. It makes those decisions on the same grid with the same word
list, all at once, since carrying them out ends in one place whatever their order. It answers with
the best words left, and for a word that failed, the entries the change went through, the letters
each of the last two entries could have where they cross, and the words that were ruled out last. It
also gives the words left in every entry. The trace has those too, and an answer that does not agree
with the trace is not shown.

**The first word list** is a file in `packages/fill/words`, beside its licence, which also travels
inside the file. A script builds it from a pinned download, leaves out slurs and marks crude words,
both listed as hashes. A crude word is never suggested or used unless the maker turns on a setting,
and always stands when the maker types it.
It is served under a name with a content hash and fetched only when a puzzle opens.

Requests and results are plain data, so the port runs over `postMessage` today and over HTTP
with a stream later. The filler never changes a document. It returns letters, and the document
takes them through `suggest`, which marks them suggested and records the run. Inside the
filler, and only there, an entry's place is called a slot.

**Modules.**

| Module                         | One responsibility                                                                                 | Hides                                                         | May import                                                                                    |
| ------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `packages/protocol/src/studio` | the document's types and the Studio wire types                                                     | nothing; it is the contract                                   | nothing in the workspace                                                                      |
| `packages/studio`              | the document's rules: check, derive, commands, changes, merge, upgrade, publish checks and compile | how entries are found, how a merge decides, every past schema | `protocol`, `engine`                                                                          |
| `packages/puzzle-files`        | reading and writing .puz and ipuz, for the API too                                                 | each format's bytes                                           | `engine`, `protocol`                                                                          |
| `packages/studio-formats`      | the document as a file says one, and as it is printed                                              | what goes in a file for other people                          | `studio`, `clues`, `puzzle-files`, `protocol`                                                 |
| `packages/fill`                | search: survey, candidates, autofill, fixes, building around theme entries                         | the algorithm, the word index                                 | nothing; the clock and the seed are passed in                                                 |
| `packages/clues`               | what can be said of a clue without judging it: warnings, how an answer is written, references      | how each warning is found                                     | `studio`, `protocol`, `definitions`                                                           |
| `packages/definitions`         | what words mean: reading a definition, and the one file that holds them all                        | how the file is cut, packed and served                        | `studio`, `protocol`                                                                          |
| `packages/typing`              | what a key does to a grid, for solving and the Studio                                              | nothing; it is the engine's navigation, keyed                 | `engine`                                                                                      |
| `packages/studio-desk`         | an open puzzle being worked on, with no screen ([DESK.md](DESK.md))                                | how a press becomes a change, and what is said of it          | the packages above, and the Studio's words                                                    |
| `apps/api/src/studio`          | routes, the one repository, publishing                                                             | SQL, the tables                                               | `packages/studio`, `protocol`, `db`, and the API's `puzzles` module for its checks and digest |
| `apps/web/src/studio`          | the Studio's screens, device storage, sync, the fill worker                                        | IndexedDB, the save loop                                      | the packages above and shared grid pieces                                                     |

Inside `packages/studio`: `derive` imports nothing but `protocol` and `engine`; `commands`
imports `derive`; `merge` imports `changes` and `derive`; `publish` imports `derive`; nothing
imports `commands` from `derive` or `publish`.

**Boundary rules.** `studio-is-pure`, `session-never-sees-the-studio` and
`studio-document-stays-in-the-studio` (section 5.3) are in `.dependency-cruiser.cjs`, with
`solving-api-never-reads-the-studio`: only the API's `app.ts` and `server.ts` reach its Studio
module. The rest go in with the code they guard:

```js
{ name: "studio-is-pure", severity: "error",
  comment: "packages/studio is the document's rules: itself, protocol and engine only. No IO, clock or randomness (INV-9's posture).",
  from: { path: "^packages/studio/src", pathNot: "\\.test\\.ts$" },
  to: { pathNot: "^(packages/(studio|protocol|engine)/src|@crossy/(protocol|engine)$)" } },
{ name: "fill-is-pure", severity: "error",
  comment: "packages/fill knows no document types and reads no clock.",
  from: { path: "^packages/fill/src", pathNot: "\\.test\\.ts$" },
  to: { pathNot: "^packages/fill/src" } },
{ name: "session-never-sees-the-studio", severity: "error",
  comment: "INV-S10: a maker's letters never reach the service that serves solvers.",
  from: { path: "^apps/session/" },
  to: { path: "^(packages/(studio|studio-formats|fill)/|@crossy/(studio|studio-formats|fill)(/|$)|packages/protocol/src/studio/)", reachable: true } },
{ name: "studio-is-a-leaf", severity: "error",
  comment: "The solve screen never imports the Studio; the Studio may import shared grid pieces.",
  from: { path: "^apps/web/src/(ui|store|input|endgame|party)/" },
  to: { path: "^apps/web/src/studio/" } },
{ name: "clue-source-vendors-stay-in-their-adapter", severity: "error",
  comment: "If a dictionary or suggestion service is added, its SDK lives in one folder.",
  from: { path: "^(apps|packages)/", pathNot: "^apps/api/src/studio/lookup/adapters/" },
  to: { path: "^apps/api/src/studio/lookup/adapters/" } },
```

Account deletion reaches the Studio through a list of per-module hooks composed in `app.ts`, so
the identity module does not import each module it cleans up after.

## 11. The seam with the grid

How squares are drawn and touched is `design/studio/GRID.md`. Its section 14 defines the
read-only slices the Studio's board takes and the intents it sends; this section states what the
document side owes it.

**Views come in slices, by concern.** The pattern, the structure, the letters, the suggestions
and each kind of mark are separate values, and each keeps its identity until its own content
changes. A keystroke replaces the letters and nothing else. One record per square was the first
shape here; it would make every layer of the board walk every square on every edit. `derive(document, previous?)`
returns the slices. Given the last view, it keeps every part whose content is the same, so the
result cannot go stale and does not depend on which command ran.

**The grid never touches the document.** It reports gestures. The Studio's board turns them into
the named commands of section 4.1, each taking squares or an entry's place. The grid's folder
cannot import this package.

**Session state is not in the document, and mostly not in the grid.** The cursor, the selected
area, the active tool and a word being tried live in the Studio's session store, because the
clue list, the Fill panel and every command read them. Hover and the press in flight are the
grid's. Autofill's letters while it works come from the fill worker. None of it is saved or
undone.

**Two details.** `partnersOf(square)` returns a list, since quarter-turn symmetry gives a black
square three partners. A shade is drawn from a named shade that follows the theme; a colour that
came in from a file is kept for export and drawn as the nearest named shade.

Panels read entries, which the grid does not need:

```ts
interface EntryView {
  dir: Dir;
  row: number;
  col: number;
  number: number;
  squares: readonly number[];
  letters: string | null;
  pattern: string; // "??TL?N"
  crossings: readonly number[];
  locked: boolean;
  themeEntry: boolean;
  revealer: boolean;
  clue: {
    id: string;
    text: string; // references read with today's number, "? Across" when the entry has gone
    state: "draft" | "final";
    accepted: boolean;
  } | null; // null: no clue, or only a blank one
  offers: readonly string[]; // letters of records offered under R3
}
```

## 12. Three models, run through the scenarios

The chosen model is A. B and C are written out far enough to run.

**A. Whole document with a revision.** Types and tables as sections 3 and 9.

**B. A log of edits with snapshots.** The document type is the same; what is stored differs.

```ts
interface Edit {
  puzzleId: string;
  seq: number;
  device: string;
  at: string;
  changes: Change[];
}
```

`studio_edits(puzzle_id, seq, device, changes jsonb, at, primary key (puzzle_id, seq))`,
append-only. `studio_checkpoints(puzzle_id, seq, document jsonb)`. A save is
`POST /studio/puzzles/{id}/edits {after: seq, edits}`, answered `200 {seq}` or `409` with the
edits since `after`. Opening a puzzle reads the last checkpoint and the edits above it.

**C. A replicated document.** A Yjs document: a map of squares, a map of answers, clue text as
shared text. `studio_docs(puzzle_id, state bytea)` and
`studio_updates(puzzle_id, id, update bytea)`. A save posts binary updates; the server merges
without understanding them.

| Scenario                                                                               | A: rows and calls                                                                                                                                                                                                                                                                                                       | B: the log                                                                                                           | C: replicated                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Gift: five words, autofill a 9 by 9, clue, send; typo found after two friends start | `PUT` create (r1). About 40 saves; accepting the autofill is one change set of about 60 squares. `POST editions`: snapshot, `puzzles` row, edition 1, a version. `POST /games`. Fix the clue, save, `POST editions`: edition 2, `change: clues`, a new `puzzles` row, the old one retired. The two rooms keep edition 1 | About 40 edit rows and a checkpoint. Publish first folds the log. Works; adds a log kept forever                     | Publish has to load the replicated document on the server to read it. Works                                                                                                                       |
| 2. Block added in a clued entry, undone, redone, saved                                 | `addBlock`: `sq/3/4/kind`, `sq/3/4/letter` and the partner's. `answers` untouched; the record waits. Undo applies the changes backward, byte for byte. Redo, one `PUT`. The record is under Words not in the grid                                                                                                       | Three edit rows, or undo as counter-edits. Works                                                                     | Works if the block, its partner and the removed letters are one transaction                                                                                                                       |
| 3. TEMPO to TEMPT, then back a day later                                               | One square changes. `ans/TEMPO` is not written. The entry offers "was TEMPO". A day later one square changes back and the clue shows. No row but the saves                                                                                                                                                              | The same                                                                                                             | The same. The clue rule does not depend on storage; a stored entry id is what would break here                                                                                                    |
| 4a. Laptop offline an hour, phone edits another corner                                 | Laptop `PUT If-Match r10`: `412`. `GET`: r20. `merge` finds no shared entry. `PUT If-Match r20`: r21                                                                                                                                                                                                                    | Laptop posts edits after 10: `409` with the phone's edits. Must rebase, which needs the same merge test              | Merges by itself                                                                                                                                                                                  |
| 4b. Both edit the same entry                                                           | `merge` clashes. `PUT {keepPrevious: "clash"}`: r21 is the laptop's, r20 is kept as a clash version. One notice                                                                                                                                                                                                         | Last writer wins per change would give DEMPT from DEMPO and TEMPT. Needs the entry test added, then the same outcome | **Breaks.** Merges per key into DEMPT without a sound, and nothing in the model can refuse. A clash has to be found afterwards and repaired                                                       |
| 5. Try a corner three ways, compare, keep one                                          | `POST versions` four times, `POST restore` three times. Four snapshot rows of about 5 KB. Compare on the device                                                                                                                                                                                                         | Versions are sequence numbers, cheap. Restore appends a large counter-edit or a checkpoint                           | Yjs snapshots need garbage collection off, so the document grows for good. Automerge does this well                                                                                               |
| 6. 21 by 21, 140 entries, rebus, circles, shading, autofilled 40 times                 | Document about 60 KB. Undo holds 40 change sets of about 12 KB, under its 2 MB cap. About 250 saves, 8 KB each compressed. Six automatic versions an hour                                                                                                                                                               | About 250 edit rows, 500 KB. Works                                                                                   | 12,000 overwritten map values leave tombstones; the stored state is several times the content                                                                                                     |
| 7. .puz with rebus imported, edited, exported                                          | Read on the device: GRBS and RTBL become `fill: "HEART"`; timer and solver state are named as left out. `PUT` create. Export lists what .puz cannot carry and writes the rebus back                                                                                                                                     | The same                                                                                                             | The same                                                                                                                                                                                          |
| 8. Saved by schema 1, opened by 3; saved by 3, opened by a tab on 1                    | `GET` returns schema 1; the chain upgrades it in memory; the next save writes 3. The old tab gets schema 3 and asks for a reload; a `PUT` from it is `409 SCHEMA_TOO_OLD`                                                                                                                                               | Every stored edit has a schema too. Old edits must be upgraded forever, or history is cut at each schema change      | **Breaks.** No schema in the replicated document. An upgrade is itself an edit; two devices upgrading at once apply it twice; an old client keeps writing the old shape and nothing can refuse it |
| 9. The maker deletes their account while a room solves                                 | `DELETE /account`: Studio rows deleted, `puzzles` row kept with the byline cleared, the game's own copy untouched, host succession as today                                                                                                                                                                             | The log goes too. Works                                                                                              | Works                                                                                                                                                                                             |
| 10. The maker joins a room on their own puzzle                                         | `GET /games/{id}` returns `ClientPuzzle`. No Studio route is called                                                                                                                                                                                                                                                     | The same                                                                                                             | The same                                                                                                                                                                                          |
| 11a. Later, two makers at once                                                         | Needs a live channel that orders changes (section 14). No document change                                                                                                                                                                                                                                               | Nearest: the log is the channel                                                                                      | Ready, at the standing price of 4b and 8                                                                                                                                                          |
| 11b. Later, a new square kind                                                          | Schema 2. The upgrade only bumps the number. Old tabs reload. Exporters name it as a loss where a format lacks it                                                                                                                                                                                                       | Old edits never mention it. Works                                                                                    | Old clients ignore or mangle it; nothing can refuse them                                                                                                                                          |
| 12. Two-word answers                                                                   | `addThemeEntry {written: "ice cream"}` writes `ans/ICECREAM {answer, themeEntry}`. Filled in the grid, the entry shows it and counts (3,5). HOT DOG and HOT TUB warn. THEIRS offers two forms as guesses. ipuz export writes `answer` and `enumeration`                                                                 | The same                                                                                                             | The same                                                                                                                                                                                          |

**Verdict.** C breaks on 4b and 8, the two scenarios about one maker on two devices and about
time, which are certain to happen. B works everywhere and costs a log that must be readable
forever, for one benefit this product does not need yet. A works everywhere and is the least to
run. Storing changes as effects, not commands, keeps the road from A to B short.

**What would change this.** Two people editing one puzzle live becoming near-term work: move to
ordered changes through an actor, which is B's transport on A's document. Documents growing past
a few hundred KB, or save volume near the figure in 9.3: send changes instead of documents. A
wish to replay the making of a puzzle: keep the device's change log and upload it.

## 13. The spike

A throwaway TypeScript core (document, checks, derive, commands, changes, undo, merge, a model
of the save path, upgrades, publish) with fast-check property tests. About 1,000 lines, outside
the repo. Fifteen properties pass at 3,000 runs each. In the two-device property, 3,000 trials
produced 775 plain saves, 752 lost responses, 100 merges and 125 clashes with no edit lost.

What it changed:

1. **Save replay.** The first design gave each save an id and replayed the answer for a repeated
   id. With a lost response and more typing, the retry carried new content under the old id, the
   server said "already saved", and the devices never converged. Now a write is "already
   applied" only when its body equals the stored document, and the device keeps the exact
   document in flight.
2. **Identical changes.** A retry clashed with itself, because the server already held the same
   changes. Changes both sides made identically now count for neither side.
3. **The letter and its standing are one value.** A laptop autofilled a square with A while a
   phone typed A in it. Merging field by field kept the letter and the laptop's suggested mark:
   the maker's own letter shown as an unaccepted suggestion, a state neither device held. `fill`,
   `suggested`, `run`, `locked` and `given` now save and merge as one value. Figma states the
   same rule for parent and position.
4. **Unknown top-level sections** were dropped by undo and merge. Each now rides as one value.
5. **The merge test needs four grids.** Found on paper before the spike and confirmed by it: two
   devices each removing one of two neighbouring blocks join their changes into one entry that
   exists in neither device's grid. Testing the merged grid as well catches it.

Also confirmed, unchanged: R1 and R2 hold under random edits; undo is exact across a reload; a
merge that succeeds equals replaying both sides' commands whenever replay has a single answer.

Not covered by the spike: the database, HTTP, IndexedDB, the filler, the format readers, clue
parts and references, and symmetry kinds other than a half turn.

## 14. What this leaves open

**Two makers at once.** Not built. What already holds: every part of the document has an
address; edits are changes with a before and an after; answer records are keyed by letters, so
two people writing a clue for one answer meet in one record; clue ids are unique across devices;
grid edits and clue edits live at different addresses; the rules run anywhere. What it would
cost: an actor per live puzzle that orders changes and applies last writer wins per address, with
the entry test for letters that arrive together; a WebSocket section in PROTOCOL.md; presence;
undo of one's own changes only; a members table; and moving the write of `studio_puzzles` for a
live puzzle behind that actor, which is a change of writer under INV-7 and the costly part. The
document format does not change. Estimate, a judgment: six to ten pull requests.

**The same answer twice, clued two ways.** Needs an optional place on an answer record and a
schema version. Until then both entries show one clue and a repeated-answer warning.

**A clue before its answer is in the grid** is written in the Theme entries panel, by answer.
A clue for an entry that is half filled has nowhere to live. If makers ask for it, a record
keyed by place is the same added field.

**Sending changes instead of documents.** `PATCH` with changes and the same `If-Match`. The
change form is already defined.

**A live push of "changed elsewhere"** in place of polling.

## 15. Questions for the owner

1. **Should a clue fix reach friends who have already started?** Today a room keeps the puzzle it
   began with. Sending clue-only fixes into a room in flight means the puzzle in a game is no
   longer fixed: a protocol change and a session change. The edition already records which fixes
   are clue-only.
2. **What should the room do when the maker is in it?** The maker knows every answer. Options:
   nothing; a "made this" label; seat the maker to watch by default. This needs one field on the
   game view and no change here.
3. **When two devices clash, is "this device wins, the other copy is kept" right?** The
   alternative is to stop and ask each time.
4. **After an account is deleted, should its published puzzles stay playable with the byline
   removed?** That is what uploads do today. The alternative is to withdraw them.
5. **May an answer from a puzzle that is not published be sent to an outside dictionary or
   suggestion service when the maker asks?** It decides whether such a source can be a server
   call at all.

## 16. Terms the glossary lacks

Each is a word constructors or their tools already use.

| Needed for                                                     | Proposed                                                   | In code                            | Seen in                                 |
| -------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------- | --------------------------------------- |
| The thing being made. "Draft" is taken by clues (draft, final) | puzzle                                                     | `studio_puzzles`, `StudioDocument` | every tool                              |
| A square that is not part of the grid                          | void                                                       | `void`                             | .jpz, Crossword Compiler                |
| A thick line between two squares that ends an entry            | bar                                                        | `barRight`, `barBelow`             | ipuz, British barred grids              |
| A letter the solver is shown from the start                    | given letter                                               | `given`                            | ipuz "initial value", .jpz "hint"       |
| ICE CREAM as against ICECREAM                                  | answer (the glossary's word, for exactly this) and letters | `answer`, `letters`                | .jpz `solution="Big Ben"`               |
| (3,5) after a clue                                             | enumeration                                                | `enumeration`                      | ipuz, Exet, British setters             |
| A named set of rules                                           | preset                                                     | `preset`                           |                                         |
| A kept copy; a published copy                                  | version; edition                                           | `version`, `edition`               | Ingrid "named versions"                 |
| The maker's own past clues                                     | clue book                                                  | `clueBook`, `studio_clues`         | Crossword Compiler says "clue database" |
| A shaded square; a circled square                              | shaded, circled                                            | `shade`, `circle`                  | every format                            |

## 17. Prior art

Read at first hand on 2026-12-21 unless marked. Pages were read through a fetcher that
summarises, so quotes are close and should be checked before being repeated elsewhere.

**Taken**

- **Figma**, [How Figma's multiplayer technology works](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/)
  and [Making multiplayer more reliable](https://www.figma.com/blog/making-multiplayer-more-reliable/).
  A document as a map of objects to properties; the conflict unit is one property; the server's
  order decides; fields that must change together are one property; a whole-file checkpoint is
  the save, with a journal added only to close a 60-second loss window. D3 and item 3 of the
  spike.
- **Linear**, the [reverse-engineered sync engine writeup](https://github.com/wzhudev/reverse-linear-sync-engine)
  (not Linear's own; the talks are video and were not read). Local-first storage, a queue of
  reversible transactions, last writer wins per property, and "throw the cache away and refetch"
  as the answer to schema change on old clients.
- **Notion**, [The data model behind Notion's flexibility](https://www.notion.com/blog/data-model-behind-notion).
  Ids that do not depend on position; the server validates a whole transaction before committing.
- **Google Drive and Docs**, [Manage revisions](https://developers.google.com/workspace/drive/api/guides/manage-revisions).
  Revisions are merged for display; named ones are kept; restore copies an old version forward.
  The Docs API offers both a strict write (`requiredRevisionId`) and a merging one.
- **Contentful** and **Sanity**, [Content Management API](https://www.contentful.com/developers/docs/references/content-management-api/)
  and [drafts](https://www.sanity.io/docs/content-lake/drafts). Draft and published as separate
  records; a version on every write; a snapshot at each publish; history thinned by age.
- **Git**, [Git Objects](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects). Unchanging
  objects and movable names. D5.
- **Stripe**, [API versioning](https://stripe.com/blog/api-versioning) and
  [idempotent requests](https://docs.stripe.com/api/idempotent_requests). Old shapes live in a
  chain of transforms, not in branches through the core; a key reused with a different body is an
  error. The chain here runs forward on documents.
- **RFC 9110** [section 13.1.1](https://www.rfc-editor.org/rfc/rfc9110.html). `If-Match`, `412`,
  and a 2xx for a change already applied; **RFC 6585** for `428`.
- **Crossword Compiler**, [Clue Editor](https://crossword-compiler.com/en/help/html/clueeditor.htm).
  A changed word's clue moves to a holding area and returns with the word, in any place, within
  one session. Also word format as a field apart from the clue, and a clue database with several
  clues per word. D1.
- **Crosshare**, [builder reducer](https://github.com/crosshare-org/crosshare/tree/master/app/reducers).
  Clues as a map from the entry's word to clue texts; orphans are kept. Also its split of publish
  problems into errors and warnings. Its flaws to avoid: duplicates told apart by grid order, undo
  that covers the grid only (21 steps), one draft per browser.
- **CrossFire**, [manual](https://beekeeperlabs.com/crossfire/docs/index.html). Layered
  dictionaries where "the score and punctuation is taken from the top-most dictionary in which it
  occurs"; edits written to a separate file of the maker's own. Section 6.1.
- **Exet**, [exet.js](https://github.com/viresh-ratnakar/exet). Every revision kept as a whole
  document with the fill settings beside it, saved after a quiet five seconds; a revision records
  the word list and minimum score in force. Section 4.4 and the autofill run record.
- **ipuz**, [the spec](http://ipuz.org/). Unknown fields kept through a round trip; a kind's
  version changes only when ignoring a new field would show the puzzle wrongly. Section 4.5.
- **Crossy's session service**, DESIGN.md sections 5 to 9. One writer, a pure reducer, commands
  as data, vectors before code, an unchanging puzzle per game.

**Read and left**

- **Yjs** ([internals](https://github.com/yjs/yjs/blob/main/INTERNALS.md)) and **Automerge**
  ([binary format](https://automerge.org/automerge-binary-format-spec/)). They buy merging
  without a server. This product has a server and wants rules that span squares. Yjs keeps old
  versions only with garbage collection off; neither has a place for a schema.
- **Event sourcing.** Greg Young, [Versioning in an Event Sourced System](https://leanpub.com/esversioning),
  and Chris Kiehl, [Event Sourcing is Hard](https://chriskiehl.com/article/event-sourcing-is-hard):
  "A new version of an event must be convertible from the old version"; a plain history table
  "gets you 80% of the value of a ledger with essentially none of the cost". Kept versions are
  that history table.
- **JSON Patch** (RFC 6902). It addresses array items by index, so a patch is only valid against
  the exact base it was made from. Changes here address squares by row and column and records by
  key.
- **.puz, .xd, Phil.** A clue tied to its number, or to its first square. Section 2, D1.
- **.jpz.** A clue points at a word id and a word is a list of squares. Sound for a finished
  puzzle; it says nothing about keeping ids through an edit.

Not verified: CrossFire's `.cfp` contents and Crossword Compiler's native file, which neither
vendor documents; that Google Docs stores an operation log.

## 18. Build order

Five pull requests, each small and tested, vectors first where behaviour is shared.

1. **The document: types, checks and derived views.** Vectors first in
   `vectors/studio/document` (valid and invalid documents, each naming the check) and
   `vectors/studio/derive` (entries, numbers, which record an entry shows, offers). Then the
   types in `packages/protocol/src/studio`, the opaque `Fill`, `check` and `derive` in
   `packages/studio` on the engine's numbering, the extended INV-6 golden, and the boundary
   rules. Nothing a user sees. Tests cite INV-S1, S3, S10, S14.
2. **Commands, changes and undo.** Vectors in `vectors/studio/commands` (document, command,
   document). `apply`, `diff`, `patch` and the history, with the spike's properties ported.
   INV-S2, S4, S5, S15.
3. **Saving to the account.** The migration for `studio_puzzles`, `studio_snapshots` and
   `studio_versions` with grants; create, open, save and list routes with the flag on create
   only; PROTOCOL.md section 12c; Testcontainers tests for the conditional save, "already
   applied", owner scope and silent logs. INV-S6, S8, S10, S11.
4. **The working copy on the device.** The store in `apps/web/src/studio`: device storage, the
   save loop, undo across a reload, and the clash rule in its simplest form, where every `412`
   keeps both copies. A puzzle now survives a reload and moves between a laptop and a phone.
5. **Publishing to a room.** Publish checks and `compile` with vectors in
   `vectors/studio/publish`; `studio_editions` and `puzzles.retired_at`; the editions route. A
   maker can send a puzzle to friends. INV-S12.

Next, in this order: `merge` so independent edits merge (INV-S7); the schema upgrade harness
with its first fixtures (INV-S9); named versions and restore; own word edits; .puz and ipuz.
