# A word up on the TV: the remote's word controls

The spec every member device follows (web, iOS, Android) when a word is up on the room's TV. All
three draw the same fold; where they differ, this file decides. The wire is PROTOCOL.md §9a,
"Showing a word"; nothing here adds to it.

Where each lives:

- **Web**: `endgame/wordFold.ts` (the column's fold), `party/remote/fold.ts` (when it folds) and
  `party/remote/PartyRemote.tsx` (what each control sends).
- **iOS**: `RoomFollower.folds` and `RoomFollower.turned` (when it folds, what the pager sends),
  `EndgameStory.swift` (the head and the clue), `EndgameDock.foldKey` (the bar).
- **Android**: `RoomFollower.folds` and `RoomFollower.turned`, `WordStoryView` in
  `EndgameStory.kt` (the head, the clue and the play key).

Why: the TV now tells a shown word in full (its page of goes, its tape, its replay, the cast key).
A person watching the TV holds the phone as a remote and cannot read both, so while the word is up
the phone keeps only what moves it.

## Terms

- **Shown**: the word up on the room's screens, `playback.word` with `playback.by`, from
  `board.playback` or a `playback` notice. A device's own Show press counts at once, before the
  server's echo (the follower applies its own touch).
- **Open**: the word open in this device's word view (Story), if any.
- **May show**: this member's touch would send: a member with the play's rows, not out of date, in
  a room with at least one screen (`board.screens > 0`). The follower's `mayShow`.

## When the word view folds

The word view is folded exactly while all three hold:

1. A word is shown.
2. The word view is open on that same word: equal `dir` and equal `num`.
3. This member may show.

Otherwise it is Story, unchanged. In particular:

- A device is never opened to a word by someone else's show (§9a). With no word view open nothing
  folds; the band's second line says who is showing which word.
- A word view open on a different word stays Story.
- The sender's device folds as soon as its own Show press goes out, since that word is open there.

## What a folded word view shows

Top to bottom:

1. **The header row**: the previous key (chevron left), the word's name (`solve.clueName`, for
   example `6 Down`), the next key (chevron right), then **Show again** and **Close** (see Copy).
   The word view's own close (the cross) is hidden while folded: Close here is the TV's, and a
   second close beside it would read as the same key. It comes back when the fold ends.
2. **The clue**: the clue's text as Story sets its title (the word's name where the puzzle has
   none), and the word's times under it, where Story keeps them. Nothing in the word view says who
   is showing the word: on the web the band's line just above says it, and a second line would only
   repeat it.
3. **The bar**: the room's play key alone, centred, spoken `endgame.play.start`. No reactions key,
   no clue list key, no steps, no speed, no tape.
4. **The board**: this device's own replay of the word stops and the word rests whole (every one
   of its keystrokes applied; on web, the story replay at rest on its last step).

Folded away: Story's rows of goes, the counts, the tape, the word view's own close and this
device's replay of the word.

## What each control does

| Control         | Sends (§9a)                                               | This device                                                                                                              |
| --------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Previous / next | A `paused` press at the room's row carrying the new word  | Opens the previous or next word in Story's pager order (the ring Story's own pager walks); stays folded on it            |
| Show again      | A `paused` press carrying the same word                   | Nothing changes; the TVs replay the word's tries                                                                         |
| Close           | A `paused` press at the same row with no `word`           | The fold ends: Story for the open word comes back (rows, clue, tape, its replay at rest whole). The word view stays open |
| Play            | A `playing` press at the row the room rests on, no `word` | Closes the word view, then follows the room as it plays. Every TV sets the word down, since a play clears it             |

The pager never sends the same word twice; Show again is the only way to replay one. A swipe that
turns the page (iOS) is the pager: it sends the new word up the same way. Unfolded, the pager only
turns the page and sends nothing.

## Other members

The band's second line while a word is shown ("Sena is showing 6 Down") is a button. A tap opens
that word in this device's word view, which then folds by the rule above. From there the same
controls work as this member: the pager sends words up as them, and Show again, Close and Play
send as them.

## Changes while folded

- **Another member shows a different word**: shown changes, the open word no longer matches, the
  fold ends and Story for the open word comes back. The band names the new word; a tap folds onto
  it.
- **The room plays or is scrubbed by anyone**: the word clears, the fold ends, Story comes back
  (the word view stays open, except on the device that pressed the folded Play).
- **The last screen leaves** (`screens` falls to 0): this member may no longer show, the fold ends.

## Copy

The web draws `remote.word.show`, `remote.word.again` and `remote.word.close` (spoken
`remote.word.showLabel`, `remote.word.againLabel`, `remote.word.closeLabel`). iOS and Android draw
`endgame.remote.showOnTv`, `remote.word.again` and `endgame.remote.closeOnTv` (spoken
`endgame.remote.showOnTvSpoken`, `remote.word.againLabel`, `endgame.remote.closeOnTvSpoken`). The
fold adds no copy of its own: the clue, the times and the play key are Story's and the room's.
