---
status: normative
---

# The check vote: UX contract

Owner-ratified 2026-07-18, from the D32 design session. This pins the experience the
Phase 15 client waves (15.4 web, 15.5 iOS, 15.6 Android) build; the wire semantics are
PROTOCOL.md sections 4, 5, 6, 10 and are not restated here. The web UI is not a visual
spec for the native apps; this document is the shared grammar, each platform supplies
its own joinery. Final strings live in `copy/check.yaml`.

Amended 2026-07-18 (same day, post-audit): a three-platform audit of the shipped waves
produced owner rulings that tighten U1, U4, and U8 below. Amendments are folded into
the rulings in place; the fix waves are 15.7 (web), 15.8 (iOS reference), 15.9
(Android copies iOS after the owner tunes 15.8 on a physical iPhone).

Amended again 2026-07-18 (device tuning): the owner tuned 15.8 on a physical iPhone
and reversed course. The luminous ring is retired on every platform (U4 rewritten);
the strip-first Bench is scrapped wholesale; iOS rebuilds as a native blocking
voting card (U2 and U8 rewritten; wave 15.10, a fresh design), and Android copies
the tuned card. Web keeps its 15.7 Proscenium, minus the ring (wave 15.11).

Amended 2026-12-29 (iPhone, tried on a phone): the card is retired on iOS. The keyboard
turns into two keys (U2, U8 and U11), what it came to is said in the clue bar (U1, U7), and
nobody sees how the others answered before they have answered (U5). Android has the same since
the same day, and the card is gone from both. Web is as it was.

## The frame

A check vote is a social negotiation about spoilers, compressed into thirty seconds.
The design's job is emotional, not informational: proposing must feel legitimate, not
embarrassing; declining must feel kind, not personal; the outcome must read as the
room's decision, not a verdict on the proposer. Every rule below serves that.

## Rulings

**U1 Verbs, not votes.** The ballot reads "Check puzzle" and "Keep solving", never
approve/reject. A no is a vote for continued play, not against a person. Failure copy
is collective and calm: "The room keeps solving" (rejected), "The vote lapsed"
(expired), "Vote ended, the grid changed" (grid broken). A terminal cancellation needs
no line; the completion or abandon surface supersedes. The word "vote" nearly
disappears from the UI; what users see is a question from a teammate.

The proposal line is "{name} wants to check the puzzle" to everyone except the
proposer, who reads "Waiting for the room" (amendment: never a self-echo, and never
a second-person contortion of the third-person template). A departed or unknown
proposer falls back to "A teammate", a chip name to "Player"; a raw user id never
renders. "Checking…" uses the single ellipsis character on every platform. Long
names truncate inside the name span only; the verb phrase survives.

On the phones the closing lines say what happened and not how the vote works: "Not yet",
"Not enough answers", "A square changed". Once a person has answered, the question's line
says who is waited for, by name while there are one or two. Names there are never cut.

**U2 Nothing blocks (rewritten at device tuning, and again on 2026-12-29).**
Play continues during a vote by wire contract, always: the room's other members keep
solving no matter what any one screen shows. On web the vote stays in transforming
product furniture (the Proscenium), never a modal, and focus is never stolen. On the phones
the owner had traded the non-blocking law for decisiveness, with a card that blocked the
board. Since 2026-12-29 the vote there takes the letters and nothing else: the board and the clue
stay to be read and touched, only somebody with an answer to give loses their letters, and
nobody loses them in the middle of a word.

**U3 Hold-to-propose.** In multiplayer the Check control is press-and-hold (~600 ms
fill; early release cancels), replacing the confirm dialog: deliberateness without
double ceremony. The button says Hold, quietly, at its end (`check.hold.cue`), since a
short press does nothing. A screen reader is not read the word and proposes at one activation, on
every platform. On the web a keyboard holds Enter or Space, as the button's description says. Solo keeps the plain confirm, and the solo auto-pass renders as
today's instant check with zero vote chrome, not one frame of it.

**U4 No clock renders (rewritten at device tuning; the ring is retired).** The
luminous ring — in both its original and Meridian registers — is retired on every
platform: the owner judged it a bad look in the hand, and the simplification is the
ruling. Nothing renders the timebox: no ring, no drain, no digits, no progress bar.
The chips settling are the vote's only live signal, and the timebox is felt only at
its end, as the lapse line. If real rooms find silent expiry abrupt, a quiet cue is
a future owner call, not a door for the ring to return through.

**U5 Faces, not numbers.** The room reads elector chips (the existing identity
system): settled chips voted, dimmed chips have not. No tallies or counts render for
the room. After a failed vote the proposer alone sees "{approvals} of {needed}". On the
phones an elector who still owes an answer sees who has answered and not how; the faces go to
their sides once they have.

**U6 The reveal is choreographed.** On a pass: the venue resolves to "Checking...",
one deliberate breath (~600 ms of stillness), then the wrong-cell marks wash across
the board in ascending cell order (whole wash under 900 ms, existing check-mark
style), and "{n} to fix" lands last. Reduced motion: marks apply instantly. On
phones the pass carries a success haptic timed to the wash.

**U7 Quiet recess, no re-litigation.** A failed, lapsed, or cancelled vote shows its
one line for about 2.5 s and withdraws (on the phones it stands in the clue bar until the person does
something in the room, and then the clue is back at once, `design/solve/ASKING.md` A27). No try-again affordance exists; a new proposal
requires a fresh deliberate hold.

**U8 The venues.**

- **Web desktop and tablet, the Proscenium**: the vote lies over the reactions for its life (proposer and
  question, chips, verbs), where the line about a call does, and the reactions are back on close. It had
  the clue's place above the grid until 2027-01-01, for up to 30 s, and on a tablet over its keys the
  clue was then nowhere (`design/solve/ASKING.md` A27). Nothing moves for it. A call to the room is gone
  sooner and goes first, and an ask waits. Where there is no
  room for the whole row, here and in the phone's strip, it gets shorter by whole words before anything touches:
  "wants to check", then the name alone, then the chips fold, then they go. Only a name too long for what is left
  is cut, and both verbs are always whole.
- **Web mobile, best effort**: a slim strip docked above the active-clue bar. Same
  store and copy; no further ceremony owed. Compromises land here, never on
  desktop — but the ballot verb is never unreachable: past a few electors the chips
  collapse to a stack before a verb ever leaves the screen.
- **iOS and Android, the two keys (2026-12-29)**: U11. The blocking card, the strip-first Bench
  and every vote surface before them are gone.

**U9 Haptic grammar (native apps).** Open: one firm impact. Each ballot: a light
tick. Pass: success, timed to the wash. Fail or lapse: two soft ticks.

**U10 Accessibility.** Vote open and resolution announced politely (aria-live,
VoiceOver, TalkBack); the ring is decorative and hidden from assistive tech; verbs
are labeled and reachable; the hold gesture has an accessible activation path;
reduced-motion signals honored everywhere motion is specified.

**U12 A full board that is wrong.** Somebody fills the last square and the puzzle does not end. They are told
once, quietly: `check.full.notRight`, with Check puzzle beside the words. Nothing says which squares or how
many, on the screen, aloud or in what is logged (INV-6).

- **When** is `vectors/full-board/says.json`, on every platform. The server says that the board is wrong with
  the letter that fills it (`fullButWrong`, PROTOCOL.md section 6), so the words never come over a finish.
  They go as soon as a square is cleared, and with the letter that puts the board right. They come again only
  for another full board. Coming into a room whose board is full and wrong says it too.
- **Where.** On the website over the reactions, after a lost connection, a call and a vote, and before an ask
  (`ASKING.md` A27). On a phone in the clue bar.
- **How it makes way.** The first letter or move gives the clue and the reactions back. What is left is small:
  beside the reactions on the website, where a press opens the line again, and at the end of the clue bar on a phone.
- **The button** asks other people, so with others in the room it is held, with the time and the fill of the
  control that is always there (U3). Hold is small under its name, and a short press does nothing. A screen
  reader's one press asks. Somebody alone presses, and is asked first, as anywhere (`check.confirm`). Where
  there is no width for the words and the button, the words are whole and the button is its mark. The small
  button that is left afterwards opens the words and asks nobody. The command menu asks as it did.
- **Who.** Anybody who can solve. Whoever watches is not told.
- **A TV** says the sentence beside the board, where a vote's question stands, with nothing to press. It stands
  until the words would go for anybody solving, and covers no letter and no clue. Open clues give the
  place to the board while the board is full.
- **Aloud** once, politely, as it comes.

**U11 The two keys (the phones).** `apps/ios/Sources/CrossyUI/Vote/` and Android's `crossy/ui/vote/`.

- **The turn.** The letters' keys gather into two, in the keyboard's own frame. It begins once
  0.8 s has passed without a key, and waits for a rebus being typed, the clue list, the
  reaction fan and the facts sheet. Until half way a touch is a letter, and turns it back, so
  no letter is ever an answer.
- **The face.** The person's own face sits in a socket between the keys. It is dragged, thrown,
  or sent by a press on a key, and can be caught at any point. The key under it takes their
  colour, all of it. Let go in the middle, it goes back.
- **The answer.** A face that has come to rest on a key is sent 0.7 s later. Taking hold of it
  before then stops that. A ballot is final (PROTOCOL.md section 10): afterwards the face gives
  a little under a finger and stays, and the question's line says "Your answer is in". A
  ballot the server refuses puts the face back in the socket, with "Your answer didn't go
  through. Answer again." One that a dropped connection took is sent again by itself.
- **The time.** In the last 8 s a face nobody has moved falls towards Keep solving, which is
  what silence comes to. It sends nothing, and can be caught. What a finger holds the face over
  as the time runs out counts. No clock renders (U4).
- **The letters back.** 1.7 s after the answer, or 1.8 s after asking, the keyboard is back,
  and a small pair of keys at the end of the clue bar has everybody's colour on their side.
  Pressing it brings the keys.
- **A message in the clue bar** has the bar while the question is on the keyboard, with its Undo
  and its time: a crew about to be invited, or a clue dismissed. What the vote comes to is
  newer, and has the words; the Undo is small beside them. A message that comes after that
  passes over it.
- **The small pair is the vote** wherever the keys are not: the clue list open, a rebus being
  typed, somebody typing, on the screen or on a hardware keyboard, a person who watches or came
  after the vote opened, and VoiceOver or TalkBack, which finds the question and both answers on
  it and has no key moved from under it. A TV has no vote.
- **On Android** the system's back puts the two keys away, as it does a keyboard: the letters
  are back, the small pair waits, and an answer that was on its way is not given. TalkBack hears
  who is on which side where the faces show it.

## Deferred by owner ruling

- **Dynamic Island / Live Activity** (iOS): the vote is a natural tenant, but the
  Live Activity surface is not touched in Phase 15.
- **Sound**: no audio anywhere; motion and haptics carry the ceremony.
- **Mobile web Bench**: the docked strip is the whole commitment.

## Rejected

A modal or center-stage lightbox **on web** (contradicts U2's web law; on the phones
the owner overruled this at device tuning — the Card is the venue); a corner card or
rail placement on desktop (sidelines the room's shared moment into notification
territory); a clue-bar takeover on mobile (the bar is the steering wheel of solving;
the vote may dock beside it, never take it); approve/reject language (U1); visible
countdown digits (manufactured anxiety); any rendered clock at all, the retired ring
included (U4); a try-again CTA after a failure (would turn the no-cooldown rule into
a spam affordance); rendering rejector identity in the resolution line (the chips
already told anyone watching; the summary should not immortalize it).
