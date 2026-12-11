// The endgame on the web (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md): a finished room
// played back. This is the surface's one entry. It takes what the device holds (the two
// routes' answers, the grid and its clues, the roster and its colours) and picks the form
// that follows from it (ENDGAME.md section 3):
//
//   the play      both routes answered: the board, the log and the word detail
//   at rest       anything else, for now: the finished board, no play control, no notice.
//                 The picks as a list (Reduce Motion, a person without the keystrokes)
//                 follow in the next change.
//
// The device decides no moment and chooses no sentence. It looks up, formats, draws and paces.
import { useMemo } from "react";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../domain/types";
import { useTheme } from "../ui/useTheme";
import { EndgamePlay } from "./EndgamePlay";
import { EndgameStage } from "./EndgameStage";
import { indexWords, logRows } from "./logRows";
import { peopleOf } from "./people";
import type { RosterMember } from "./people";
import { buildPlayLog } from "./playLog";
import { renderPicks } from "./sentences";
import { StageBoard } from "./StageBoard";
import type { EndgameData } from "./wire";

const NO_DOTS: ReadonlySet<number> = new Set();
const noColor = (): string => "transparent";

export function Endgame({
  data,
  puzzle,
  members,
  letters,
}: {
  data: EndgameData;
  puzzle: Puzzle;
  /** The room's roster: names and wire colours. */
  members: readonly RosterMember[];
  /** The finished board's letters, as the game view holds them. */
  letters: ReadonlyMap<number, string>;
}) {
  const { theme } = useTheme();

  // The roster arrives as a fresh array whenever the room's presence changes. The endgame
  // reads only names and colours from it, so it is keyed on those: a teammate reconnecting
  // must not rebuild the log under a play in progress.
  const rosterKey = members
    .map((m) => `${m.userId}\u0000${m.name}\u0000${m.color}`)
    .join("\u0001");
  const roster = useMemo(
    () => members.map(({ userId, name, color }) => ({ userId, name, color })),
    // Keyed on content, not identity: see above.
    [rosterKey],
  );
  const people = useMemo(
    () => peopleOf(roster, theme === "dark"),
    [roster, theme],
  );
  // Names alone decide the sentences, so a theme change repaints and rebuilds nothing.
  const names = useMemo(() => peopleOf(roster, false), [roster]);

  const words = useMemo(
    () => indexWords(puzzle.acrossClues, puzzle.downClues),
    [puzzle],
  );
  const wirePicks =
    data.kind === "play" || data.kind === "list" ? data.picks : null;
  const picks = useMemo(
    () => (wirePicks === null ? [] : renderPicks(wirePicks, names.nameOf)),
    [wirePicks, names],
  );
  const keystrokes = data.kind === "play" ? data.keystrokes : null;
  const log = useMemo(
    () => (keystrokes === null ? null : buildPlayLog(keystrokes)),
    [keystrokes],
  );
  const rows = useMemo(
    () =>
      log === null || keystrokes === null
        ? []
        : logRows(log, keystrokes.rows, picks, words),
    [log, keystrokes, picks, words],
  );

  if (log !== null)
    return (
      <EndgamePlay
        puzzle={puzzle}
        log={log}
        rows={rows}
        picks={picks}
        words={words}
        people={people}
      />
    );

  // Neither route answered, or neither has yet: the finished board at rest. No play control
  // and no notice.
  return (
    <EndgameStage
      cols={puzzle.cols}
      rows={puzzle.rows}
      board={
        <StageBoard
          puzzle={puzzle}
          log={null}
          letters={letters}
          colorOf={noColor}
          dots={NO_DOTS}
          interactive={false}
          label={Copy.solve.grid.name({ cols: puzzle.cols, rows: puzzle.rows })}
        />
      }
    />
  );
}
