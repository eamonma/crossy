---
title: Join a friend's game
group: playing
entry: JOIN
platforms: [web]
standIn: true
watches:
  vectors: [identity/room-colors.json]
  keys: [join.invite.bodyGuest, settings.account.guestExplanation]
why: >-
  The invite asks somebody to choose before they have seen the room. The screen can say watch or solve.
  It has no place for what the others will see of them.
reader: Somebody on a phone who has pressed a friend's link and is asked to sign in to something new.
answer: >-
  Press the link your friend sent, and sign in to solve together. To look first, choose
  {arrival.guest.watch}: you see every letter as it goes in, and you can't type.
---

Sign in with {arrival.welcome.continueWith provider=apple} or {arrival.welcome.continueWith provider=discord}.
{arrival.welcome.anotherWay} sends a code to your email, so you need no password. The first time,
Crossy asks {arrival.name.title} Your friends see the name you give.

```board
shows: room
rows: ["#OWL#", FLOAT, "A..R.", R...., "#...#"]
you: 7A 2
friends: { Mara: 6A 3, Sena: 3D 4 }
says: The bright square is yours. Mara and Sena each have a mark in the corner of their square.
```

Your friends see the square you are on and each letter as you type it, pencil letters too.

If you are watching and want to play, the ways to sign in are in the line at the top of the room.
