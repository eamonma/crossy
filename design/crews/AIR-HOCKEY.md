---
status: normative
---

# Air hockey on a crew's floor

Companions: `packages/air-hockey/air-hockey.json` has every number the platforms share, `vectors/air-hockey/` says
what they come to and outranks this page, and `ARCHITECTURE.md` section 10 is the floor it is played on. The iPhone,
Android and the web have it. What is the web's own is under "On the web", and what is Android's own is under
"On Android".

## What it is

A crew's floor has its solved puzzles round a table, and a glass that slides over them to read them by. The glass
slides like a puck. A low wall comes up round a part of the floor, a thin sheet of ice lies over the puzzles there,
the table goes down until its top is level with the ice and its ring is the circle in the middle, and the glass is the
puck. The reader has a mallet with a band in their own colour, and one of the crew's animals stands on the other.
When the wall goes down again every puzzle and every animal is where it was, and the glass is in its seat.

First to five. Whoever let a goal in serves, and seven seconds in one half give the glass to the other. Nothing is on a
clock: a serve waits for as long as the reader likes, and after six seconds with no hand on the screen, or a call,
everything stops until there is one. There is nothing to win and nothing to lose, and no puzzle is touched.

## The rink

432 by 836 of its own points, with corners of 58 and a goal of 42% of its width at each end. It is the same for every
crew and on every screen: a small one shows it smaller, with floor at its sides. A place on the floor is 120 of them.
Three sizes were tried. On 400 by 752 a shot was over before it was seen, and on 464 by 900 a mallet on a small phone
was under 30 points across. Everything goes `pace` times as fast as on the first of these, so a longer rink is not a
slower game.

The mallet is 46 points ahead of the finger, or the finger would be over it. It is exactly where the finger puts it,
with no spring and no smoothing. Only the speed it gives the glass is evened out, over 12 milliseconds.

Everything is worked out 240 times a second and drawn between two steps, so a phone that draws 60 frames plays the
same game as one that draws 120. Each half of the ice is worked out by itself, with its own mallet and its own goal, and is
told nothing of the other but the glass as it crosses the line. A whole match is one value: it is written down when
the app goes away, and goes on where it was for a day.

## The glass

It is the crystal the crew reads by, clear, with the puzzles bent in it. Clear glass on pale puzzles is hard to see, and
what makes it seen is round it and not in it: the ice is two thirds opaque by day and half by night, black squares
under it are faint, the glass is dark at its foot, and there is a soft ring of shade there that goes with it. By night light also
gathers softly toward its edge. There was a bright line round it, and it was refused: it looked like an outline and not like glass.
At the worst of 50 places its edge is 2.4 to 1 against the ice by day and 1.8 to 1 by night, standing still, and at the middle one
2.7 and 3.1.

## The light

While the wall is up the floor's low sun, or the lamp in the glass by night, gives way to one large soft lamp nearly
overhead, a little to one side so that round things stay round. There are no long shadows and no glint, and the ice is as bright
in one place as in another. The light comes as the wall rises and goes as it sinks. While nobody has served nothing
is drawn, however the phone is tipped.

## The animals

Whoever brought the mallets plays. The far mallet, pressed or held between two points or while the reader is to serve,
is a menu of the crew's own animals, and choosing one begins a new match. There are four ways of playing, and which title's
animal has which is `plays` in the numbers.

| Way      | Such as      | Does well                                         | Can be learned                                                                         |
| -------- | ------------ | ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| steady   | the penguin  | a little of everything                            | is wrong about fast shots by a little more the faster they are                         |
| keeper   | the tortoise | reads what comes, and seldom leaves its line      | hits softly, leaves a glass that lies far out for a while, and is worse at a bank shot |
| attacker | the hare     | goes for everything and hits hard                 | is out of its place after a shot, and one that comes straight back finds an open goal  |
| banker   | the crab     | plays off the walls, and reads a bank shot itself | leans toward the wall it will use next, and is worst at a straight one                 |

An animal sees only what is on the ice. It looks 22 times a second, takes a moment to notice a shot, runs the same physics on to
where the glass will cross, and is less sure the faster that comes. It loses honestly: it works out the right thing and now and then does a
lesser one that somebody might have done. It never shakes its aim. Two goals ahead it does so more often, and two behind
it stops and is a little sharper. In some hundreds of matches against three made-up hands, a weak one won 1 to 6 in a hundred, a fair
one 65 to 88 and a good one 97 or more, and a match took three to five minutes.

A crew that has earned no animal still has a mallet to play, which plays steadily by itself.

## The way in

The floor makes the first move, in answer to a flick: a glass let go while it is still going, at 200 points a second or more and at
no less than two thirds of the fastest it went. A finger that brings the glass to a puzzle slows down there, and is not one.

- **The wall answers.** Where a flicked glass meets the edge of the screen a piece of the rink's wall is up to meet it, and sinks
  again. Each bounce raises a longer piece, and the seventh at the latest closes the wall. Then the glass goes to lie before the
  reader's mallet, and the wall waits ten seconds.
- **An animal brings two mallets.** After a flick, once the glass is still, whoever broke the ice, or else whoever is nearest the table,
  comes with them and puts one down on each side. They stay.

A mallet is taken by a press, a drag or a hold, and the wall comes up under the finger. Nothing has to be known, counted
or read.

Counted over made-up visits of 90 seconds: somebody who only reads saw a mallet or a piece of wall in 0 to 1 visit of a hundred.
Somebody who looks about had the mallets in 98 to 100, after about 15 seconds, a piece of wall in 97 and the whole wall in
5 to 13. Somebody who throws the glass had the mallets in 3 seconds and the whole wall in 7 to 10. Each of
the two was counted by itself, and they ship together.

Once found, **Air hockey** is a row in the crew's menu. **Turn off air hockey** is under it, for one person on one phone:
no wall, no mallets, and one row, **Turn on air hockey**. With VoiceOver on the rows are there from the start, as finding
the mallets takes sight. VoiceOver can start a match, hear the score and leave. It cannot play, and the row says so.

With Reduce Motion the mallets are simply there after a flick, no wall answers, and the floor fades out whole and the rink in.
The game is the same.

## On the web

`apps/web/src/crews/floor/hockey/`, on the physics of `packages/air-hockey` itself. The rules above are the web's too,
and this is what a window, a mouse and a keyboard add.

- **A mouse has the mallet from its first move until the rink goes down, with no button held.** A match is three to five
  minutes, and a trackpad held down for that long can be neither lifted and set down again nor hit with. A button
  that is held does no harm. The mallet is right under a mouse, which hides nothing, and the pointer is not drawn while it is
  on it. A finger has it as on a phone, 46 points behind.
- **Outside the rink** the mallet keeps to its half and its wall, and the mouse is itself again, for what is written there. Once the mouse has left
  the window, or has lain still for half a second, there is no hand on it: after six seconds everything stops. Where it comes back
  the mallet is put down and hits nothing on the way.
- **A hidden page, another window in front, a lost canvas or the way back to the crew's page** stop the match at once and write it down.
  A smaller window shows the same rink smaller, with the match going on.
- **In a wide window** the rink has all of the height, with the way out and the score at its two sides. The wall
  that answers a flick goes round the window, however wide that is, and becomes the rink's when a mallet is taken.
- **A flick by mouse** leaves the table at 420 pixels a second or more, however little the heavy glass has moved by then. Before, a
  quick one was taken for the glass put back in its seat. A flick is told by the last 40 milliseconds of the hand's own way, and not by
  the speed the floor sends its glass on with, which is evened out for longer.
- **With a keyboard or a screen reader** Air hockey is among the floor's own controls from the start, since a page cannot tell who
  listens. It begins a match, says each score, chooses another animal and leaves, by Leave or Escape. It cannot play,
  and says so. There is no other game in its place.
- **Putting the glass back in its seat** ends a match by touch alone: a mouse is on the glass only by having hit it.
- **Frames.** The match goes in its own steps whatever the screen does, and nothing is rendered by React but a score. On an M1 Max at 1440 by
  900, two pixels to a point, a frame of the rink takes 0.6 ms of the page's time and could be drawn 245 times a second, where
  the floor could be 353. A slower chip gets fewer pixels, as everywhere on the floor.

A mouse makes the animals easier. With the three made-up hands above, and a mouse taken to be twice as fast as a finger, a fair one won 87 to
98 in a hundred against 64 to 86, a weak one 7 to 30 against 0 to 6, and a good one 97 or more either way. Nothing was changed for it.

Counted over 60 made-up visits of each kind, by the speeds a real pointer tells: somebody who looks about had the mallets in 97 to 100 of a
hundred, after about 15 seconds, by mouse and by touch alike, and somebody who throws the glass in all of them. Somebody who
only reads had them in 10 to 17, and not in 0 to 1: one in ten of the fingers that are lifted early, before the glass is at its
puzzle, tells the speed of a flick. The lower count was made with the speed a finger really had.

## What is kept, and where

On the phone, or in the browser, for each person who signs in there: that the mallets were found, that the game was turned off, the match
that was on, and how each match against an animal ended, the last 200. Nothing shows the last of these. None of it leaves the phone or the browser, and
deleting the account there deletes it.

## On Android

`:floor` has the rink and the match, and `crossy.ui.floor` draws and drives them. The rules above are Android's too, and
this is what its phones add.

- **All the places a finger was.** Android hands over several places of a finger with each frame, with the time of
  each. The mallet goes through all of them in the order and at the times they came, so a fast finger is followed and not only
  where it was last.
- **The edges are the match's.** The bar at the foot goes away while the wall is up, and a mallet can be drawn in from either edge without
  that being the way back. The first swipe up from the foot brings the bar back for a moment and does not leave the app. The way
  back leaves the rink, and does nothing while a finger has the mallet. Nothing on the floor moves over as the bar goes.
- **TalkBack** has the rows in the menu from the start, hears each score, chooses another animal and leaves.
- **What is kept** is in a file of its own that is in no backup and goes to no other phone.
- **Haptics** are the phone's own primitives, and plain clicks where a motor has none. A run of walls is thinned to what can be
  felt apart.
- **A slow phone** draws fewer points and then sixty frames, as everywhere on the floor. The match is the same at any number of frames.

## Tried and refused

- **Three codes to get in:** an animal that hits the glass back, a bank shot off three edges, and a spin of the table. Refused as
  hard to find. They also went off by themselves: in an hour of throwing the glass about the first began 3 to 8 games, the second 5 to 8 and
  the third 16 to 18, and the spin did so 0.6 times an hour for somebody only reading.
- **Coloured and smoked glass.** Far easier to see, at 4.6 to 1 by day, and no longer the glass the crew reads by.
- **The floor's own light.** A low sun threw a long shadow and a bright net of light ahead of the glass, and by day its edge fell to
  1.16 to 1. A lamp straight overhead was as even as the one that was kept, and made everything flat.
- **The glass pinched on the line.** Two mallets that both reach the line can hold the glass between them. Each stops a glass's
  radius short.
