---
status: normative
---

# The solve page's frame (web)

Owner direction, in their words: "should we make the panels movable and resizable with minimal
affordances compared to studio", "we can wholly rethink the clues under on wide screens thing",
and of the prototype: "i think layouts are good to implement."

This covers the web's solve page from 768 points wide: a desk, and a tablet either way up. A
phone keeps its own column (`apps/web/src/styles.css`, "Board sizing on a phone").

## The rules

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| W1  | **One function places everything.** `solve()` in `apps/web/src/solveLayout/layout.ts` takes the room under the toolbar, the text size, the puzzle's shape and the person's own choice, and returns a rect for every panel. The on-screen keys count in it too, while they stand. It is pure.                                                                                               |
| W2  | **The board's place comes from the window, the grid's size, and whether the on-screen keys stand under it (W8).** Never from the clues, who is here, or what anybody else does. So the loading page draws the board where it will stand (it takes the grid for a 15 by 15, as most are). Only the window, the person's own hand, or the keys coming and going moves it.                    |
| W3  | **One frame from loading to the finished room.** The loading page, the solve, the check vote, the finish and the finished room all stand in `SolveFrame`, and so does the waiting room a puzzle is made in (`slop/BoardPlace.tsx`).                                                                                                                                                        |
| W4  | **A clue of any length has one height.** The band over the board sets a clue in one line, or two or three smaller ones.                                                                                                                                                                                                                                                                    |
| W5  | **The next clue is in view.** A list that follows your clue keeps two rows past it.                                                                                                                                                                                                                                                                                                        |
| W6  | **Nothing moves in the document.** A panel moves on the page only, so focus, scroll and the order a screen reader hears are the same in every arrangement: the chosen clue, the board, the reactions, Across, Down.                                                                                                                                                                        |
| W7  | **A layout is one person's.** Kept on the device, once for wide windows and once for upright ones, and never sent. A value that cannot be read is the page's own choice.                                                                                                                                                                                                                   |
| W8  | **The keys stand where a finger is the main pointer.** A room opens with the on-screen keys if the browser says its primary pointer is coarse, and else without. The first letter, Backspace or arrow from a keyboard puts them away for the rest of the room. A touch never brings them. After that only the person's own press of the keys button moves them, and what they chose holds. |

## Where the clues go

The page chooses the largest board, and then the most clues:

- **Either side** where that costs the board nothing: Across on the left, Down on the right.
- **One side** where two would make the board smaller. Across and Down stand next to each other if
  there is room, else one over the other.
- **Under** in an upright window.

Where a side has room for more than one newspaper column, the list takes as many as show every
clue, up to three. How many there is room for is the window's matter; how many are used is the
clues', and moves only the list's outer edge (W2). The people stand at the foot of Down.

In a short window the band and the reactions stand beside the board, which has their height. A
board is never drawn past 1000 points: past that, the eyes travel further for no larger a word.

What the room says in a toast, such as "Dismissed 2 Down" with its Undo, lies over the reactions, wherever they
stand. That is where the line about a call or an ask stood, and it covers no clue, no letter and no key
(`solveLayout/toastsOnTray.ts`).

### Over the on-screen keys

The keys take 151 points of the height, so everything else gives the board its own:

- **Sideways**, the board has all the height the keys leave. Beside it are the clue at the head,
  Across and Down next to each other, and the reactions at the foot. The clues are on the right, or
  on the left for somebody who chose that.
- **Upright**, the board has the width, or all the height the rest leaves. Under it are the clue, the
  reactions and the keys. The lists are behind one button at the end of the clue, which opens the
  sheet a phone has. Where one side costs the board less than a twelfth, the lists stand there instead.
- **A puzzle small enough** to have its largest square anyway keeps the band over it and its lists.

A person's side is kept over the keys. Either side, under, and a size of their own wait until the keys
are away, so the panel and the command menu offer the sides alone and the dashed line is gone.

## The keys

On a tablet the on-screen keys stand under the frame, never over it. The frame has the room they leave,
and `solve()` is told how tall they are, so the panels can make way for the board. They keep a
keyboard's width, 40rem, in the middle of the page:
a key as wide as a hand is slower to type on.

- **At the start of a room** the page asks one thing, whether the primary pointer is coarse, and
  remembers nothing from the last room. It is known before the first frame, so the loading page and
  the waiting room keep the keys' room too (W3).
- **The keys button** is in the room's bar beside pencil, for somebody who can type, once touch is
  known: from the start on a tablet, and from the first finger or pen on the board of a laptop with a
  touchscreen. A desk with a mouse never sees it. Nothing in the bar moves when it comes.
- **The board changes size at most once in a room** unless the person presses the button: when a
  keyboard is first used, or after the finish if the keys are still there ("The finished room"). It
  changes at once, without motion, in the frame the keys go. Somebody who taps squares and types
  letters on a tablet with a keyboard sees it once.
- **A spectator, a room opened finished and a room its host ended** have no keys, and the board has their
  room.
- **A window under 500 points tall**, which is a phone on its side, has no keys: they would leave the
  board too small to read. Turned upright, the phone has them.

The rule is `keysAtStart()` and `keysAfter()` in `apps/web/src/input/wideKeys.ts`, and it is pure. A phone held
upright always has its keys.

## A person's own choice

- **The six pictures** are in the panel your own square opens, at the end of the room's bar: a
  layout is yours, and so is that panel. The command menu has the same choices.
- **`\`** hides the clues and brings them back. Nothing else moves.
- **The dashed line beside the board** lights as the pointer nears. Dragged, it moves the board's
  edge; the lists' outer edges stay. Double-click is the usual size, Escape lets go, and the arrow
  keys move it when it has the keyboard.

A choice that would leave the squares too small waits for a window that holds it.

## The finished room

The story stands where Down was, or on the clues' one side, or under the board. With the clues
either side, the clue list stands where Across was, from the finish on: the list the finished room
already has (`design/post-game/ENDGAME-SURFACE.md` 5.1), with nothing to open. Elsewhere the circle
at the end of the bar opens it.

**A finish over the on-screen keys** leaves the board where it is. The keys fade with the rest of the
solve and their room stays free under the board, while the story goes down to the window's foot. The
board takes the finished room's place once, where that is least seen:

- behind the titles, when their stage hides the whole room, or when they are on the TV;
- in a room with no titles, as the solve is first played, when the board empties to start again.

Until one of those it does not move, however long that is.

## Adding an arrangement

1. Add its name to `Place` and `PLACES` in `layout.ts`, and give it a rect for every panel in
   `solve()`. `layout.test.ts` then checks it at every window and puzzle: nothing overlaps, nothing
   leaves the page, and the board ignores the clues.
2. Name it in `solve.layout.place` and `solve.layout.command` (`copy/solve.yaml`). The picture draws
   itself.

A panel says which rect it takes by its `data-place` (`frame.css`). To add a panel, add its rect to
`Solved` and its name to both.
