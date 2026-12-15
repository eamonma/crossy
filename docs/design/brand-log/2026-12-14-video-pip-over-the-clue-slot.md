---
verdict: rejected
date: 2026-12-14
---

A floating video resting above the clue slot with a band of board between them (iOS room,
2026-12-14, the first device pass of the deck published as the keyboard): the gap read as
arbitrary. Then the ruling: "actually the pip should sit over the clues". And the next
pass, with the video's bottom edge on the top of the keys: "the video is too close to the
keyboard. how can we refine this systematically and in a maintainable, future proof way".
The rule now: the video covers exactly the clue slot, its bottom edge on the slot's bottom
edge, and the keys keep the gap they always had above them. Design and the system's own
margin are separate things in the code, and a Debug build can draw the line
(`apps/ios/DESIGN.md` section 4).
