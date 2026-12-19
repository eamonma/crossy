// The titles at rest, at the head of a finished room's clue list (ENDGAME.md 5.9, "Watching them
// again"): a heading with the one control that plays the reveal again from the top, then each
// title as it played, its name, its line and who, each a dot in their colour and a name. Quiet, in the list's own type;
// the board stays the hero. The endgame fills the slot once the reveal is over on this device
// (credits.ts `restingCredits`); a room without titles leaves it empty, and the list is as it was.
import { Copy } from "@crossy/copy/web";
import { PlayIcon } from "@radix-ui/react-icons";
import { createContext, useContext } from "react";
import type { Credit } from "./credits";

export interface RestingTitles {
  readonly credits: readonly Credit[];
  /** Play the reveal again from the top, on this page. */
  readonly play: () => void;
  /** Play one title's moment alone (the Marquee): its index into the titles as sent. */
  readonly playOne: (index: number) => void;
}

/** The titles at rest; null while the reveal plays, and for a room without titles. */
export const RestingTitlesContext = createContext<RestingTitles | null>(null);

export function useRestingTitles(): RestingTitles | null {
  return useContext(RestingTitlesContext);
}

export function TitlesSection({
  credits,
  onPlay,
}: {
  credits: readonly Credit[];
  onPlay: () => void;
}) {
  return (
    <section className="ec-titles" aria-labelledby="ec-titles-head">
      <div className="ec-titleshead">
        <h3 id="ec-titles-head" className="ec-titleslabel eg-caps">
          {Copy.endgame.reveal.list.title}
        </h3>
        <button
          type="button"
          className="ec-again"
          data-again=""
          onClick={onPlay}
        >
          <PlayIcon width={14} height={14} aria-hidden />
          <span>{Copy.endgame.reveal.again}</span>
        </button>
      </div>
      <ol className="ec-credits">
        {credits.map((c, i) => (
          <li key={i} className="ec-credit">
            <span className="ec-creditname">{c.name}</span>
            <span className="ec-creditline">{c.line}</span>
            {c.people.length > 0 && (
              <span className="ec-creditwho">
                {c.people.map((p) => (
                  <span key={p.id} className="eg-name-lead">
                    <i className="eg-dot" style={{ background: p.color }} />
                    <span className="eg-name">{p.name}</span>
                  </span>
                ))}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
