// The screening's board: the endgame's stage board (StageBoard) on the TV's moonlit paint, painted
// frame by frame from the TV's replay player. A correct letter wears its square's owner, a wrong one
// is ringed in its typist's colour, and the squares a caption names are outlined together. The rest
// of the board steps back (the veil) only while the board stands still on a wrong state or rests on
// a moment; while it moves, the outline is the highlight, as on a phone (ENDGAME-SURFACE.md 2.8).
// Painted imperatively, as the endgame paints it: no render per frame.
import { useLayoutEffect, useRef } from "react";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../../domain/types";
import { StageBoard } from "../../endgame/StageBoard";
import type { StageBoardApi } from "../../endgame/StageBoard";
import type { ScreenPlayer } from "../follower/screen";
import { TV_WASH_ALPHA } from "./tvColor";

const NO_DOTS: ReadonlySet<number> = new Set();

export function ScreeningBoard({
  player,
  puzzle,
  colorOf,
}: {
  player: ScreenPlayer;
  puzzle: Puzzle;
  colorOf: (userId: string | null) => string;
}) {
  const api = useRef<StageBoardApi>(null);
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    let spot = "";
    let instant: boolean | null = null;
    let still = false;
    const board = api.current;
    board?.invalidate();
    board?.setRest(false);
    return player.onFrame((f) => {
      const b = api.current;
      if (b === null) return;
      if (f.instant !== instant) {
        instant = f.instant;
        b.setInstant(f.instant);
      }
      b.paint(f.pos, f.forward);
      if (f.still !== still) {
        still = f.still;
        layer.current?.toggleAttribute("data-still", still);
      }
      const key =
        f.spot === null ? "" : `${f.veil ? "v" : ""}${f.spot.join(",")}`;
      if (key !== spot) {
        spot = key;
        b.spotlight(f.spot, false, f.veil);
      }
    });
  }, [player, colorOf]);

  return (
    <div ref={layer} className="tv-layer">
      <StageBoard
        ref={api}
        puzzle={puzzle}
        log={player.board}
        colorOf={colorOf}
        dots={NO_DOTS}
        interactive={false}
        wash={TV_WASH_ALPHA}
        label={Copy.party.screening.name}
      />
    </div>
  );
}
