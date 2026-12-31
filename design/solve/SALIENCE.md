---
status: normative
---

# The board makes room: a clue that names another clue

Owner direction, in their words: "i think we should explore directions for the board to have
adaptive salience." "ducking is exactly what i had in mind. eg if i am on a clue mentions another
clue it should duck the other things (eg teammate highlights etc) to highlight the other clue. we
should rank". "tiers are implementation details but three is good for now". "pulse is very not
salient for a busy board."

This is the shared behaviour the web, iOS and Android build from. It owns which marks step back,
when, how far and what comes forward. Each platform owns its paint: the web is not a visual spec
for the phones. Which clues a clue names is decided by DESIGN.md D26. Both are pinned by
`vectors/salience/`, whose README gives the shapes. Calling the room is `FLARE.md`, and nothing
here changes it.

## The point of view

When your clue says "See 17-Across", the board already knows where to look. On a busy board it says
so in a whisper: a faint tint among other people's squares, pucks and stickers. So the other people
lower their voices and the named entry speaks up, for as long as you are on the clue. Nothing
moves, nothing pulses, and nobody leaves. When you go, the board comes back.

## Words used here

- **Linked entry**: an entry the viewer's clue names, by number or as one of the starred clues.
- **Friend**: another person whose cursor this board draws.
- **Forward squares**: the viewer's square, the viewer's word, every square of the linked entries,
  and every square a call to the room is marking.
- **Resting**: how the board looks today, and whenever this rule is not at work.

## The rules

Each rule is a pass or fail test. Y-numbers are stable; cite them in tests and reviews.

### The tiers

**Y1 Every layer has a tier.** `vectors/salience/layers.json` lists every layer a board paints,
which platforms paint it, and its tier. A platform keeps its own table of its layers, and a test
holds the table equal to the file and finds every painted layer in it, so a new layer fails until
someone gives it a tier here.

| Tier                 | Layers                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Never steps back** | Black squares, plain squares, a maker's picture on them, the lines and the frame. Letters, pencil letters, clue numbers, circles and shading. The viewer's square, word and outlines, the pencil underline, the rebus ring and its lens, the reaction picker, the word loupe. Wrong marks and the check's reveal. The conflict flash. A friend's ring in the outlined style. Crosstopher. |
| **May ask for room** | The linked entries. The called word and the called squares.                                                                                                                                                                                                                                                                                                                               |
| **Steps back**       | A friend's coat on their square, their arrow, their puck (initial, photo or count), and the hairline round their word in the outlined style. Stickers, their counts and their bursts. The owner colours of a finished board, which this rule never meets (Y3).                                                                                                                            |

The tier is the same in light and dark and in both mark styles. The reasons, where they are not
plain:

- **Wrong marks never step back.** They are a fact about the letters, the same for everyone, and
  they stand until the letter changes. A mark that faded whenever you read a certain clue would
  hide a mistake for no reason you could see.
- **Numbers, circles and shading never step back.** You find a named entry by its number, and a
  clue that names another is often about the circles.
- **Plain squares never step back.** Dimming the whole board is right for a one-second call. For as
  long as a clue takes to solve it would read as a board that is switched off.
- **A friend's ring in the outlined style never steps back.** That style is a person, or their
  system, asking for contrast, and the ring is held to 3:1. The coat, puck, arrow and word hairline
  still step back.

### When

**Y2 The board steps back** while all of these hold: the viewer's clue names at least one entry
that exists (D26); at least one friend is on the board; and the rule applies (Y3) and is on (Y4).
It lasts as long as they do, not for a moment.

**Y3 Where it applies.** A live board, in a game that is `ongoing`, where the viewer has a cursor of
their own. It does not apply on the TV, in the endgame, in a replay, on a finished or ended board,
on the maker's grid, or on any board drawn without a cursor.

**Y4 It can be off.** The decision takes one value, on or off, on by default. Off, a clue that names
another looks exactly as it did before this rule: the linked entry keeps its resting tint and
nothing steps back. Calling the room is not part of this and still makes the board step back.

**Y5 A quiet board does not change.** With no friend on the board every pixel is as it was, on any
clue: no layer steps back, the linked entry keeps its resting tint, and the viewer's own stickers
keep their strength.

### What stays forward

**Y6 Forward squares.** Marks on a forward square keep their full strength: a friend standing in a
linked entry, in your word or on your square looks as they do at rest. A mark that covers several
squares, such as the hairline round a friend's word, stays only if every square it covers is
forward. Stickers are one layer and step back together, forward squares included, because a sticker
hides the letters under it.

**Y7 Linked entries come forward.** While the board is back, a linked entry's tint deepens until it
clears the floors in Y11. Stepping back alone cannot do it: at rest a linked square carries between
an eighth and a half of the weight of a friend's square. It is one flat ground on whole squares: no
ring, no outline, no pulse. Where a linked entry crosses the viewer's word it is painted as linked,
as today, and the viewer's own square always keeps its own look.

**Y8 The starred clues are the same rule.** A revealer can link a quarter of the grid. Every starred
entry comes forward and everything else steps back, with no smaller mode for large sets: D26 ruled
that a quieter tier would be a second grammar for one idea, and looking at it bears that out. The
theme reads as a shape, which is what the clue is asking you to see.

### How far

**Y9 By half.** A layer that steps back gives up half its strength: 0.5 of its opacity, or half of
its colour's way back to the plain square. This is one number for every layer and platform. It is
gentler than any platform's duck for a call.

**Y10 Friends are still there.** A friend's puck keeps a distance of at least 15 from the plain
square. A friend who is typing is seen as before in the ways that matter: every letter they place
arrives at full ink, a conflict still flashes at full strength, and their puck still moves.

**Y11 The linked entry leads.** Four floors, in every theme, light and dark, for every roster
colour of the viewer and the friend. Distances are measured as below.

1. A linked square weighs at least as much as the heaviest friend's square that has stepped back:
   the ratio is 1.0 or more. (Before this rule it was 0.12 to 0.54.)
2. A linked square is at least 2 from the viewer's word, so the two never read as one.
3. A linked square is at least 2 from the viewer's square and closer to the plain square than the
   viewer's square is, so your cursor is still the strongest thing on the board.
4. Every letter on a square whose ground this rule deepens keeps 4.5:1, pencil included. A pencil
   letter that would fall short deepens toward ink only as far as the floor needs, as on a called
   word. Everywhere else a letter can only gain contrast, because grounds move toward the plain
   square.

**How to measure.** The distance between two colours is their Euclidean distance in OKLab, times 100. The weight of a friend's square is its distance from the plain square averaged over its area:
the ground outside their marks, and the puck and arrow taken as solid in their colour. The puck is
its largest form, the photo or count, of radius 7 in a square 36 units wide, 11.9% of the area; the
arrow is 1.9%. The weight of a linked square is the distance of its ground from the plain square.
Letters, numbers and stickers are left out: letters and numbers do not change, and a sticker is gone
in five seconds.

### Moving

**Y12 It waits until you stop.** The board steps back once the answer to Y2 has been yes for 300 ms
without a break, and comes forward once it has been no for 300 ms. So running through the clues
never makes it flicker: it changes at most once in 300 ms, and a clue you only pass through changes
nothing. The resting tint of a linked entry still arrives at once with the cursor, as today.

**Y13 The legs.** Stepping back takes 200 ms, easing out. Coming forward takes 250 ms, easing in and
out. Neither is longer than the wait in Y12, so a leg always ends before another can begin and none
has to turn round halfway.

**Y14 From one linking clue to the next** the board stays back. The new entries come forward and the
old ones let go in the same frame as the cursor: only stepping back and coming forward are ever
eased. During the 300 ms after leaving for a clue that names nothing, the squares that were forward
stay forward, so a friend standing in the old entry does not dip on the way out.

**Y15 It ends at once** when the rule stops applying or is turned off: no wait and no leg. The
finish, in particular, finds a whole board.

**Y16 Reduced motion.** The state holds, because it is information and not movement. Only the change
is different: a cut in place of each leg. The wait stays.

### Two askers

**Y17 A call while the board is back.** The call's own duck runs as `FLARE.md` F9 says, to its own
depth, over the squares F9 names, linked entries among them. Where both rules act on a layer, the
deeper wins, so nothing comes forward on the way down. When it ends, the board returns to where this
rule has it, not to rest. For as long as the called word and squares are marked they are forward
squares here too (Y6).

**Y18 A linking clue during a call** starts its own wait and steps back when the wait ends. The
call's timing does not change by a frame, and with nothing linked a call looks exactly as it did.

**Y19 The others.**

- _A check vote_ changes nothing here: its card, keys or strip are not part of the board. If it passes, the
  reveal and the marks arrive at full strength over a board that is still back.
- _A rebus entry_ does not change the clue, so the board keeps the state it had. The ring, the
  letters and the lens are at full strength.
- _A sticker thrown while the board is back_ makes its entrance at half strength with its layer. Its
  movement says it arrived.
- _A friend who walks into a linked entry_ is at full strength there, and back to half when they
  leave: a change with their move, not a leg.
- _The last friend leaving, or the first arriving,_ changes the answer to Y2 and so waits like any
  other change.

### Spoken

**Y20 What is owed.** Nothing is announced when the board steps back: the clue has just been read,
and it named the entry itself. What a sighted person gets and a listener does not is the tint on the
linked rows of the clue list, which matters most for the starred clues, where the clue gives no
numbers. So a linked row in the clue list says that it is linked, straight after its name
(`solve.speech.linkedClue`: "17 Across, named by your clue. Canyon reply"). This holds with or
without friends on the board, and with Y4 off.

## Where to start each platform's paint

Measured against the tokens in `vectors/themes/themes.json` and the roster in
`vectors/identity/roster.json`, across every theme, with the friend at half strength:

| Platform        | Resting linked tint         | Forward                                                     | Linked square's weight, before to after | Ratio to the heaviest friend, before to after |
| --------------- | --------------------------- | ----------------------------------------------------------- | --------------------------------------- | --------------------------------------------- |
| Web, light      | `--cell-xref`               | the viewer's square colour at 0.7 over the plain square     | 6.6 to 7.6, then 8.5 to 9.2             | 0.40 to 0.51, then 1.00 to 1.18               |
| Web, dark       | `--cell-xref`               | the same at 0.5                                             | 2.1 to 7.9, then 10.2 to 12.4           | 0.12 to 0.44, then 1.10 to 1.28               |
| iOS and Android | the viewer's colour at 0.07 | the viewer's colour at 0.20, both mark styles, a suggestion | 2.3 to 2.7, then 6.8 to 7.7             | 0.19 to 0.22, then 1.03 to 1.14               |

On the phones 0.20 is stronger than the viewer's word (0.14 tinted, 0.10 outlined) and weaker than
the viewer's square (0.32, 0.40). At 0.18 floor 1 holds and floor 2 fails. Pencil at 0.20 falls to
2.86:1 on some colours, so it needs the deepening in Y11.4; iOS already has it for the called word.

Three more facts from the paint code, for whoever builds next:

- iOS draws a friend's word hairlines at one opacity for the whole board, and Android picks each
  rim's from the square at its centre. Both are right for a call and neither is Y6, which asks
  whether every square under the hairline is forward.
- iOS, Android and the web each step stickers back as one layer already, which is Y6 as it stands.
- Android's dip for a call is a duck of its own (`BoardDuck.TREATMENT_DIP`, 0.72), iOS's is 0.55, and
  the web's is 0.7 on marks and 0.55 on grounds. None of them changes.

## The decision is a value of its own

Each platform writes the decision as a pure function: the board's facts in (on or off, whether it
applies, the viewer's square and word, the linked squares, the friends, a call's squares), and the
forward squares out, with the time passed in for Y12 to Y16. It knows nothing of rooms, stores or
views, so it runs on a small made-up board as well as on a live one. The view only paints it.

## What this does not do

- It moves no cursor, camera or focus, and takes no key.
- No pulse, no ring, no flash, no sound, no haptic, no announcement.
- It sends nothing and nobody else can tell. Each person's board makes room for their own clue.
- It does not link the other way: standing in 17 Across says nothing about who names it (D26).

## Tests each platform owes

By Y-number: Y1 (the table, and every painted layer in it), Y2 to Y8 and Y17 from `board.json`, Y5
again as a whole board drawn both ways and compared, Y9 to Y11 across every theme and roster colour,
Y12 to Y16 from `clock.json`, Y18 by running a call with and without this rule and comparing its
timing, and Y20. `links.json` holds D26 for all three.
