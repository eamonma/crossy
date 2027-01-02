---
title: Make your first puzzle
group: studio
entry: FIRST
platforms: [web]
flag: studio
standIn: true
watches:
  vectors: [studio/create.json, studio/publish.json]
  keys: [studioFill.ending.filledNext]
why: >-
  Each screen of the Studio says what to do on that screen. None can show the whole way from a word to a
  friend, or what a good first puzzle is.
reader: Somebody on a laptop who solves every day, has never made a puzzle, and has one word in mind.
answer: >-
  Type one word, let the Studio fill the other squares, write the clues, and send a friend the link. Start
  with a {studio.create.mini}, which has about ten clues.
---

## Start with a word

```board
shows: making
rows: ["#OWL#", ....., ....., ....., "#...#"]
theme: [1A]
says: Our word is OWL. The Studio has added four black squares.
```

Open {shell.nav.studio}. Under {studio.start.word}, type a word of three, four or five letters, choose
{studio.create.mini} and press {studio.create.submit}. If you have made a puzzle before, press
{studio.list.new} first. Your word goes into the grid in green.

## Fill the grid

```board
shows: making
rows: ["#OWL#", FLOAT, ADORE, RIDGE, "#EYE#"]
theme: [1A]
suggested: [4A, 6A, 7A, 8A]
says: The Studio's words are gray, because they are suggestions.
```

Press {studioWords.fill.autofill}. The other words come in gray.

1. Click a word that your friend would know, like FLOAT, and press {studioWords.fill.word.accept}.
2. Press {studioWords.fill.autofillAgain}. FLOAT stays, and the rest changes.
3. When you like all of them, press {studioWords.fill.acceptAll}.

## Write the clues

```board
shows: making
rows: ["#OWL#", FLOAT, ADORE, RIDGE, "#EYE#"]
theme: [1A]
you: 4A 1
says: 4 Across is waiting for its clue.
```

Press {studio.layouts.clues.name} at the top and write a clue for the word on the screen. For FLOAT, ours is
"Stay on top of the water". {studioClues.entry.nextWithoutClue} takes you to the next word, until
every word has a clue.

If the answer is plural, the clue is too. The Studio warns you when they may not match.

## Publish the puzzle

Click {studio.list.untitled} at the top left and give the puzzle a name. Then press
{studio.layouts.review.name}. Put right what stands under {studioWords.problems.errors} and
{studioWords.problems.toFinish}. When the page says {studioWords.problems.ready}, press
{studioPublish.publish.action}.

## Send it to a friend

```board
shows: room
rows: ["#OWL#", FL..., ....., ....., "#...#"]
friends: { Mara: 4A 3, Sena: 6A 1 }
says: Mara and Sena have your link, and have started.
```

Press {studioPublish.room.start}, then {studioPublish.room.copy}, and send the link. People solve your puzzle
because you sent them a link. Crossy has no public list of puzzles.

Look under the title before you go. {studio.editor.saved} means that you can open the puzzle on any device
where you sign in. {studio.editor.savedHere} means that clearing the browser's data deletes the puzzle.
