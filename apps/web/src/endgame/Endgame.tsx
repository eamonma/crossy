// The endgame on the web (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md,
// ENDGAME-WEB-ROOM-PROTO.md): a finished room played back in the solving room's own frame. This
// is the surface's one entry. It takes what the device holds (the two routes' answers, the grid
// and its clues, the roster and its colours, the room's reactions) and picks the form that
// follows from it (ENDGAME.md section 3):
//
//   play      both routes answered: the board, the column (Paper and Story) and its one bar
//   list      a person without the keystrokes: the picks as a list on the finished board
//   rest      neither route answered: the finished board, an empty column, no notice
//   loading   the answers are on their way: the finished board, the column's name
//
// Nothing the solve placed moves (EndgameRoom.tsx). The device decides no moment and chooses no
// sentence. It looks up, formats, draws and paces.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ReplayWakeMount } from "../crosstopher/WakeMount";
import type { Clue, Puzzle } from "../domain/types";
import type { ResolvedReactionSet } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { useTheme } from "../ui/useTheme";
import { EndgameRoom } from "./EndgameRoom";
import type { EndgameForm } from "./roomBits";
import { peopleOf } from "./people";
import type { RosterMember } from "./people";
import { EndgamePlayer } from "./player";
import type { PlayerRoom } from "./player";
import { EngineContext } from "./playerContext";
import { buildPlayLog } from "./playLog";
import { RoomContext } from "./roomBits";
import type { RoomBits, SolveHandover } from "./roomBits";
import type { EndgameData } from "./wire";
import { QuietContext, createQuietSlot } from "./pageQuiet";
import { WordActionContext, createWordActionSlot } from "./wordAction";

export type { SolveHandover };

export interface EndgameProps {
  data: EndgameData;
  puzzle: Puzzle;
  /** The room's roster: names and wire colours. */
  members: readonly RosterMember[];
  /** The finished board's letters, as the game view holds them. */
  letters: ReadonlyMap<number, string>;
  /** The room's own reactions: the tray, the `/` ring, the stickers. */
  reactions: UseReactions;
  reactionSet: ResolvedReactionSet;
  /** The clue the solve ended on: the band names it until the endgame lights another. */
  clue: Clue | undefined;
  /** The solve cursor's square: the keyboard's focus square starts there. */
  cursor: number | null;
  /** The solve as it stood, on a finish seen live in this session: the handover and the
   * completion drawing. Absent for a room opened already finished. */
  handover?: SolveHandover | undefined;
  /** The toolbar's clock: the solve seconds of the moment the board shows, or null for the
   * room's own final time (the finished board). */
  onClock?: ((seconds: number | null) => void) | undefined;
  /** Drawn at the head of the room, inside the player's context (the room's replay remote). */
  head?: ReactNode;
}

export function Endgame(props: EndgameProps) {
  const { data, puzzle, members, reactions, reactionSet, onClock } = props;
  const { theme } = useTheme();
  const dark = theme === "dark";
  // Read once: the handover belongs to the mount that saw the finish.
  const [handover] = useState(props.handover);
  const initialClue = useRef(props.clue).current;

  // The roster arrives as a fresh array whenever the room's presence changes. The endgame reads
  // only names and colours from it, so it is keyed on those: a teammate reconnecting must not
  // rebuild the play under a replay in progress.
  const rosterKey = members
    .map((m) => `${m.userId}\u0000${m.name}\u0000${m.color}`)
    .join("\u0001");
  const roster = useMemo(
    () => members.map(({ userId, name, color }) => ({ userId, name, color })),
    // Keyed on content, not identity: see above.
    [rosterKey],
  );
  const people = useMemo(() => peopleOf(roster, dark), [roster, dark]);

  const play = data.kind === "play" ? data : null;
  const room = useMemo<PlayerRoom | null>(
    () =>
      play === null
        ? null
        : {
            puzzle,
            members: roster,
            log: buildPlayLog(play.keystrokes),
            finished: play.keystrokes.rows,
            picks: play.picks,
            words: [...puzzle.acrossClues, ...puzzle.downClues],
            initialClue:
              initialClue === undefined
                ? null
                : {
                    number: initialClue.number,
                    direction: initialClue.direction,
                  },
          },
    [play, puzzle, roster, initialClue],
  );

  const send = useRef(reactions.send);
  send.current = reactions.send;
  const darkNow = useRef(dark);
  darkNow.current = dark;
  const player = useMemo(
    () =>
      room === null
        ? null
        : new EndgamePlayer(room, darkNow.current, (emoji, cell) =>
            send.current(emoji, cell),
          ),
    // The theme repaints through setDark below, never rebuilds the play.
    [room],
  );
  useEffect(() => {
    if (!player) return;
    player.start();
    return () => player.stop();
  }, [player]);
  useEffect(() => player?.setDark(dark), [player, dark]);
  useClock(player, onClock);

  const bits = useMemo<RoomBits>(
    () => ({ reactions, options: reactionSet.options, people }),
    [reactions, reactionSet, people],
  );

  // The word view's slot, filled by whatever the head mounts (the room's remote: Show on TV).
  const [wordSlot] = useState(createWordActionSlot);
  // The page's quiet, turned on by whatever the head mounts while a TV plays the room.
  const [quietSlot] = useState(createQuietSlot);

  const form: EndgameForm =
    data.kind === "play" ? "play" : data.kind === "list" ? "list" : data.kind;

  return (
    <RoomContext.Provider value={bits}>
      <EngineContext.Provider value={player}>
        <WordActionContext.Provider value={wordSlot}>
          <QuietContext.Provider value={quietSlot}>
            {props.head}
            <EndgameRoom
              form={form}
              puzzle={puzzle}
              letters={props.letters}
              picks={data.kind === "list" ? data.picks : null}
              solve={handover}
              cursor={props.cursor}
              initialClue={initialClue}
            />
            {/* The finish wake in the replay: every time play runs the game through to the finish,
            the black square beside the last square opens its eyes, as on a live finish
            (crosstopher/replayWake.ts). A layer over the board, never in it. */}
            {player && (
              <ReplayWakeMount
                replay={player}
                count={player.log.count}
                finalCell={
                  player.log.events[player.log.count - 1]?.cell ?? null
                }
                board={puzzle}
              />
            )}
          </QuietContext.Provider>
        </WordActionContext.Provider>
      </EngineContext.Provider>
    </RoomContext.Provider>
  );
}

/** The toolbar's clock: the player's moment while it stands anywhere but the finished board, the
 * room's own final time there and in every other form. */
function useClock(
  player: EndgamePlayer | null,
  onClock: ((seconds: number | null) => void) | undefined,
): void {
  const report = useRef(onClock);
  report.current = onClock;
  useEffect(() => {
    let last: number | null | undefined;
    const set = (v: number | null) => {
      if (v === last) return;
      last = v;
      report.current?.(v);
    };
    if (!player) {
      set(null);
      return;
    }
    const push = () => set(player.getSnapshot().pill);
    push();
    const off = player.subscribe(push);
    return () => {
      off();
      set(null);
    };
  }, [player]);
}
