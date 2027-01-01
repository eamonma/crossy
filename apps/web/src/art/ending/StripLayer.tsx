// A strip of boards over a board of the finished room, from the moment the last letter settles until everybody's
// colors are back. The finish draws those in from the top left corner (ui/mosaicReveal.ts, endgame/titles/fired.ts),
// and the last board goes from over them in the same wave: one movement, and never a plain board between the two.
import { useEffect, useState } from "react";
import type { Puzzle } from "../../domain/types";
import { useEnding, useEndingShow } from "./EndingProvider";
import { usePlainGrid } from "../plainGrid";
import { StripBoard } from "./StripBoard";

/** How long the last board takes to go, as ending.css has it. */
const GOES_MS = 2280;

/** The finish is drawn this soon after the last board is over, or it never was on this screen. */
const JUST_MS = 250;

type Stage = "away" | "playing" | "going";

export function StripLayer({
  puzzle,
  letters,
  again = false,
  aside = false,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  /** Over the finished board, for somebody who asked to see it again. */
  again?: boolean;
  /** That board shows something other than the finish. */
  aside?: boolean;
}) {
  const show = useEndingShow();
  const ending = useEnding();
  const plain = usePlainGrid();
  const { strip } = ending;
  const playing =
    ending.shows === "playing" && ending.again === again && !aside;
  // On a TV another board takes this one's place as the finish begins (party/tv/PartyTv.tsx).
  const [stage, setStage] = useState<Stage>(() =>
    !again && ending.over !== null && Date.now() - ending.over < JUST_MS
      ? "going"
      : "away",
  );
  if (playing && stage !== "playing") setStage("playing");
  if (!playing && stage === "playing") setStage(aside ? "away" : "going");
  useEffect(() => {
    if (stage !== "going") return;
    const timer = setTimeout(() => setStage("away"), GOES_MS);
    return () => clearTimeout(timer);
  }, [stage]);
  // Made ready while the last letter settles, so that its first moment is not late.
  const ready = !again && show?.holds === true;
  const away = stage === "away" && !ready;
  if (strip === null || show === null || plain || away) return null;
  return (
    <div
      className="ending ph-no-capture"
      data-strip={stage}
      data-held={strip.held || undefined}
      data-shown={stage !== "away" || undefined}
      aria-hidden
    >
      <StripBoard
        puzzle={puzzle}
        letters={letters}
        show={show}
        play={strip}
        playing={stage === "playing"}
        again={again}
      />
    </div>
  );
}
