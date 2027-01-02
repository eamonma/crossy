---
title: Put several letters in one square
group: playing
entry: REBUS
platforms: [web, ios, android]
standIn: true
watches:
  vectors: [v1/reducer/normalization.json]
  keys: [solve.rebus.start]
why: >-
  The box says what a rebus square is once it is open. Somebody who does not know the word has no reason to
  press a key called Rebus.
reader: Somebody on a phone, sure of a ten-letter answer, whose letters stopped after the sixth square.
answer:
  ios, android: >-
    When an answer has more letters than squares, tap the square that needs the extra letters, then tap
    {solve.rebus.legend} on the letter keys and type them all there.
  web: >-
    When an answer has more letters than squares, click the square that needs the extra letters, press
    {keys:rebus} and type them all there.
---

Say the clue is "Darling (10)", you are sure of SWEETHEART, and the board has six squares. The answer goes in
as S, W, E, E, T, HEART, with HEART in the last square. The word going down through that square uses HEART
too, so its clue can tell you whether you have the right square.

```board
shows: try
rows: [SWEET., W#A##B, A#G##E, R#E##A, MARKET]
you: 1A 6
wants: { 1A 6: HEART }
says: Try it here. The last square of SWEETHEART needs all of HEART.
done: HEART is in one square. The word going down is HEARTBEAT.
```

## On a phone or tablet

platform: ios, android

1. Tap the last square. If a letter is already there, HEART will replace it.
2. Tap {solve.rebus.legend}, at the left end of the bottom row of letter keys. A small box opens beside the
   square.
3. Type HEART.
4. Tap the check mark, which is now where {solve.rebus.legend} was. HEART goes into the square and the cursor
   moves on.

## On a computer

platform: web

Click the square and press {keys:rebus} to open the box. Type HEART, then press {keys:rebusDone}.

## The next long answer

Crossword solvers call a square like this a rebus. A puzzle that has one usually has more, often with the same
letters, so try HEART in the next answer that seems too long.
