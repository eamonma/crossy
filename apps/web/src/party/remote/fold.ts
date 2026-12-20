// The word view folded to a remote (endgame/wordFold.ts, the spec in party/remote/WORD-ON-TV.md).
// Pure: whether this screen's open word is the one up on the room's TVs, so its word view keeps
// only the word's controls. The sender's phone folds as soon as its own show is sent, since the
// follower holds its own touch at once; another member's folds once its line opens the word here.
import type { PlaybackWord } from "@crossy/protocol";
import type { FollowerView } from "../follower/follower";

const same = (a: PlaybackWord, b: PlaybackWord): boolean =>
  a.dir === b.dir && a.num === b.num;

/** Folded while a word is up on a TV, it is the word open here, and this member may move it. */
export function folds(
  view: FollowerView | null,
  open: PlaybackWord | null,
): boolean {
  return (
    view !== null &&
    view.mayShow &&
    view.shown !== null &&
    open !== null &&
    same(view.shown.word, open)
  );
}
