---
verdict: rejected
date: 2026-12-13
---

Story's sheet (RC device pass, 2026-12-13): a pull that was finicky to start and precise to
commit ("the drag bar seems finnicky and maybe very precise?"), and its motion and easing
("i dont think the sheet animation & animation easing is right": a 0.18 s fade in, a
0.26 s ease-out down that ignored the finger, a spring back that overshot). Now a full-width
grabber, a lower line with UIKit's projection, and one critically damped spring both ways.
