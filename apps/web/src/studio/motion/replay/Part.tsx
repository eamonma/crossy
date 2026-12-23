// Small pieces the replay's panels are made of.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/studio";
import { Figures } from "../../Figures";
import type { Replay, ReplayState } from "./replay";

export interface Shown {
  readonly replay: Replay;
  readonly state: ReplayState;
}

const grouped = new Intl.NumberFormat("en-US");
export const num = (n: number): string => grouped.format(n);
/** A number in a column: its digits line up. */
export const Num = ({ of }: { of: number }) => <Figures>{num(of)}</Figures>;

/** The sentence for a screen reader. While it plays the sentences go by too fast to be read out, so
 * only one that is held on is spoken, and the last. */
export function Spoken({
  playing,
  sentence,
}: Pick<ReplayState, "playing" | "sentence">) {
  return (
    <span className="sr-only" role="status">
      {playing ? Copy.studioMotion.replay.label : sentence}
    </span>
  );
}

export function Part({
  title,
  beside,
  note,
  children,
}: {
  title: string;
  beside?: string | undefined;
  note?: string | undefined;
  children?: ReactNode;
}) {
  return (
    <section className="rp-part">
      <h3>
        {title}
        {beside !== undefined && (
          <span>
            <Figures>{beside}</Figures>
          </span>
        )}
      </h3>
      {children}
      {note !== undefined && note !== "" && <p className="rp-note">{note}</p>}
    </section>
  );
}

/** An entry's name. Pressed, that entry is followed through the run. */
export function EntryName({ replay, state, slot }: Shown & { slot: number }) {
  const name = replay.run.nameOf(slot);
  return (
    <button
      type="button"
      className="rp-name"
      aria-label={Copy.studioMotion.replay.follow({ entry: name })}
      aria-pressed={state.following?.slot === slot}
      onClick={() => replay.follow(slot)}
    >
      {name}
    </button>
  );
}
