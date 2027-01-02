---
verdict: liked
date: 2026-12-19
---

The party TV switches between Roll call and the open clues calmly, and says why the first time.
Proposed: a longer wait before a stall, scaled to the grid's size, and several letters in a short
time before the board comes back. The owner approved it and added the message: in each room, a short
line gives the reason the first time a switch happens.

As built (`apps/web/src/party/tv/phase.ts`, `switchReason.ts`, `SwitchToast.tsx`): a stall waits 30
s plus 6 s per square of the grid's longer side, at most 3 minutes (a mini about a minute, a daily
two, a 21 by 21 about two and a half). Once the open clues are up, the board comes back only on 3
letters within 30 s. The first switch for each reason in a room (the room went quiet, typing picked
up again, a phone turned the open clues on or off) gets one plain line, low and centred on the
keys' raised colour, which leaves on its own after about seven seconds and is never shown for that
reason in that room again, a reload included. No sound marks any of these switches.

Rejected in the same ruling: the flat 60 s stall, handing the board back on the first letter, and
any sound for a stall or its end.
