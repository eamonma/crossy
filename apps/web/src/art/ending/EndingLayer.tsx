// An ending that is a whole board, a strip of them or a show, over a board of the finished room, from the moment the
// last letter settles until everybody's colors are back. The finish draws those in from the top left corner
// (endgame/bloomDrawing.ts, endgame/titles/fired.ts), and the last of the ending goes from over them in the same wave: one
// movement, and never a plain board between the two. A show that is skipped has squares awake on it, and Crosstopher
// wakes as the finish begins, so what is left of it goes at once.
import { useEffect, useState } from "react";
import type { Puzzle } from "../../domain/types";
import { useEnding, useEndingShow } from "./EndingProvider";
import { usePlainGrid } from "../plainGrid";
import { StagedBoard } from "./StagedBoard";
import { StripBoard } from "./StripBoard";

/** How long the last board takes to go, as ending.css has it. */
const GOES_MS = 2280;

/** The finish is drawn this soon after the last board is over, or it never was on this screen. */
const JUST_MS = 250;

type Stage = "away" | "playing" | "going";

export function EndingLayer({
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
  const { strip, staged } = ending;
  const whole = strip ?? staged;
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
  if (whole === null || show === null || plain || away) return null;
  const board = { puzzle, letters, show, playing: stage === "playing", again };
  return (
    <div
      className="ending ph-no-capture"
      data-layer={stage}
      data-held={whole.held || undefined}
      data-cut={
        (stage === "going" && staged !== null && !staged.done) || undefined
      }
      data-shown={stage !== "away" || undefined}
      aria-hidden
    >
      {strip !== null ? (
        <StripBoard {...board} play={strip} />
      ) : (
        staged !== null && <StagedBoard {...board} play={staged} />
      )}
    </div>
  );
}
