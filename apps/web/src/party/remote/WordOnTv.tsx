// Show on TV, in a finished room's word view, beside the word's name: it puts the word up on
// every TV in the room (PROTOCOL.md §9a, a paused press carrying the word), where it rises out of
// the board and its tries play back. While this word is up, Show again plays it again and Close
// takes it down; the word stays open on this screen either way.
//
// Offered only to a member whose touch the fold would send (`mayShow`): a screen, a device
// without the play's rows and an out-of-date member are ignored, so they are offered nothing.
import { Copy } from "@crossy/copy/web";
import type { PlaybackWord } from "@crossy/protocol";
import { TvMinimal } from "lucide-react";
import type { ShownWord } from "../follower/follower";
import "./remote.css";

export interface WordOnTvProps {
  /** The word open in the word view. */
  readonly word: PlaybackWord;
  readonly mayShow: boolean;
  /** The word up on the room's TVs, if any. */
  readonly shown: ShownWord | null;
  onShow(word: PlaybackWord): void;
  onClose(): void;
}

const same = (a: PlaybackWord, b: PlaybackWord): boolean =>
  a.dir === b.dir && a.num === b.num;

export function WordOnTv({
  word,
  mayShow,
  shown,
  onShow,
  onClose,
}: WordOnTvProps) {
  if (!mayShow) return null;
  const label = Copy.solve.clueName({ number: word.num, direction: word.dir });
  const up = shown !== null && same(shown.word, word);
  return (
    <span
      className="remote-word"
      data-part="word-on-tv"
      data-up={up || undefined}
    >
      <button
        type="button"
        className="remote-word-key"
        aria-label={
          up
            ? Copy.remote.word.againLabel({ label })
            : Copy.remote.word.showLabel({ label })
        }
        onClick={() => onShow(word)}
      >
        <TvMinimal aria-hidden className="remote-word-tv" />
        {up ? Copy.remote.word.again : Copy.remote.word.show}
      </button>
      {up && (
        <button
          type="button"
          className="remote-word-key"
          aria-label={Copy.remote.word.closeLabel({ label })}
          onClick={onClose}
        >
          {Copy.remote.word.close}
        </button>
      )}
    </span>
  );
}
