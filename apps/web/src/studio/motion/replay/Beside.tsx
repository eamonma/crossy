// What a replay puts beside the grid, over the panels that stand there: the sentence, and why while
// it is held, on one side; the words so far on the other. With room on one side only they are one
// under the other.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useSource } from "../../../grid/source";
import type { BesideGrid } from "../../contracts";
import { Controls } from "./Controls";
import type { Replay, ReplayState } from "./replay";
import { Said } from "./Said";
import { Why } from "./Why";
import { WordsSoFar } from "./WordsSoFar";
import "./replay.css";

export function Beside({
  replay,
  beside: { main, list },
  controls,
  onEnd,
}: {
  replay: Replay;
  beside: BesideGrid;
  /** There is no room for them under the grid. */
  controls: boolean;
  onEnd: () => void;
}) {
  const state = useSource(replay.state);
  const shown = { replay, state };
  return (
    <>
      {main !== null &&
        createPortal(
          <div className="rp-beside" data-replay-part>
            {controls && <Controls {...shown} onEnd={onEnd} />}
            <Told {...shown} withList={list === null} />
          </div>,
          main,
        )}
      {list !== null &&
        createPortal(
          <div className="rp-beside" data-list data-replay-part>
            {!state.playing && <WordsSoFar {...shown} />}
          </div>,
          list,
        )}
    </>
  );
}

/** The sentence, and under it what there is to know while the replay is held. */
export function Told({
  withList,
  ...shown
}: {
  replay: Replay;
  state: ReplayState;
  withList: boolean;
}) {
  const { playing, over, moment, following } = shown.state;
  const top = useRef<HTMLDivElement>(null);
  // Another step starts with what it says, however far down the last one was read.
  useEffect(() => {
    top.current?.closest(".st-beside, .rp-under")?.scrollTo?.({ top: 0 });
  }, [moment.step, following]);
  return (
    <>
      <div ref={top}>
        <Said {...shown} />
      </div>
      {(!playing || over) && (
        <div className="rp-why">
          <Why {...shown} />
          {withList && <WordsSoFar {...shown} />}
        </div>
      )}
    </>
  );
}
