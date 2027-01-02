// The finish's bloom on a room's board, played once where the last letter was seen to land: the board fills with
// everyone's colours, holds, and lets go (BloomBoard.tsx draws it). It starts at once, from who wrote in each square
// last, and takes who was first right when it lets go: a square that changed colour while the board stands full
// would be seen to.
import { useCallback, useMemo, useState } from "react";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../domain/types";
import { identityColor } from "../ui/identityRoster";
import type { StackMember } from "../ui/primitives";
import { useTheme } from "../ui/useTheme";
import { BloomBoard } from "./BloomBoard";
import { lastWriters } from "./owners";
import type { WriterSource } from "./owners";
import { UNKNOWN_COLOR } from "./people";
import type { EndgameSource } from "./useEndgameData";
import { useFirstRight } from "./useFirstRight";

export function FinishBloom({
  store,
  source,
  puzzle,
  letters,
  members,
  plain,
  onSettled,
}: {
  store: WriterSource;
  /** Where to ask who was first right, or null where there is nobody to ask (demo/EndgameLab.tsx). */
  source: EndgameSource | null;
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  members: readonly StackMember[];
  /** Everyone in the one neutral: a quiet phone's, while a TV in the room has the names to say (ENDGAME.md
   * ruling 52). */
  plain: boolean;
  /** The colours have let go. */
  onSettled: (settled: boolean) => void;
}) {
  // A finished board's writers never change (INV-4).
  const [writers] = useState(() =>
    lastWriters(store, puzzle.cols * puzzle.rows),
  );
  const firstRight = useFirstRight(source);
  const [settled, setSettled] = useState(false);
  const settle = useCallback(() => {
    setSettled(true);
    onSettled(true);
  }, [onSettled]);
  const isDark = useTheme().theme === "dark";
  const colors = useMemo(
    () =>
      new Map(
        members.map((m) => [
          m.userId,
          plain ? UNKNOWN_COLOR : identityColor(m.color, isDark),
        ]),
      ),
    [members, isDark, plain],
  );
  return (
    <BloomBoard
      puzzle={puzzle}
      letters={letters}
      owners={settled ? (firstRight ?? writers) : writers}
      colors={colors}
      onSettled={settle}
      ariaLabel={Copy.completion.mosaic}
    />
  );
}
