// The endgame on the web (design/post-game/ENDGAME.md, ENDGAME-SURFACE.md,
// ENDGAME-WEB-ROOM-PROTO.md): a finished room played back in the solving room's own frame. This
// is the surface's one entry. It takes what the device holds (the two routes' answers, the grid
// and its clues, the roster and its colours, the room's reactions) and picks the form that
// follows from it (ENDGAME.md section 3):
//
//   play      both routes answered: the board, the column (Paper and Story) and its one bar
//   list      a person without the keystrokes: the picks as a list on the finished board
//   rest      neither route answered: the finished board, an empty column, no notice
//   loading   the answers are on their way: the board as the solve left it, or, in a room opened
//             finished, the board waiting for its letters; the column's name
//
// Nothing the solve placed moves (EndgameRoom.tsx). The device decides no moment and chooses no
// sentence. It looks up, formats, draws and paces.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import {
  EndingWords,
  useEnding,
  useEndingShow,
} from "../art/ending/EndingProvider";
import { ReplayWakeMount } from "../crosstopher/WakeMount";
import type { Clue, Puzzle } from "../domain/types";
import type { ResolvedReactionSet } from "../reactions/reactionSet";
import type { UseReactions } from "../reactions/useReactions";
import { useReducedMotion } from "../ui/settings/useReducedMotion";
import { useTheme } from "../ui/useTheme";
import { EndgameRoom } from "./EndgameRoom";
import type { EndgameForm } from "./roomBits";
import { sayPersonalities } from "./personalities/reader";
import { isTonight } from "./personalities/tonight";
import { usePersonalitiesState } from "./personalities/usePersonalities";
import type { Placed } from "./personalities/usePersonalities";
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
import { RestGlazeContext } from "./titles/GlazedRest";
import type { RestGlaze } from "./titles/GlazedRest";
import { KilnFinish } from "./titles/KilnFinish";
import type { FinishHold } from "./titles/KilnFinish";
import { Marquee } from "./titles/Marquee";
import { sayTitles } from "./titles/reader";
import { restingCredits } from "./titles/credits";
import { plainBoard } from "./titles/scene";
import type { Scene } from "./titles/scene";
import { TitlesReveal } from "./titles/TitlesReveal";
import { RestingTitlesContext } from "./titles/TitlesSection";
import type { RestingTitles } from "./titles/TitlesSection";
import { WordActionContext, createWordActionSlot } from "./wordAction";
import { WordFoldContext, createWordFoldSlot } from "./wordFold";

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
  /** The wall clock (ms) of a finish this page caught up with rather than saw land (a
   * reconnect): the titles' ceremony runs from it, and never starts once it is over. */
  finishAt?: number | null | undefined;
  /** The member reading the room: their buzz and their colour at their own name. */
  selfId?: string | null | undefined;
  /** Last on the log's page, once the titles are over: what comes next (crews/FinishOffer.tsx). */
  next?: ReactNode;
  /** Whose place round the board is pressed while it is stepped back (around/), and their squares. */
  picked?: Placed | null | undefined;
  /** The light went from that place: to a row, or with the board off its finish. */
  onTaken?: (() => void) | undefined;
  /** Whether the titles are playing, or may be about to. */
  onTitles?: ((playing: boolean) => void) | undefined;
  /** A TV is showing the room: it stages the titles, and this page stays quiet. */
  tvInRoom?: boolean | undefined;
  /** The server's finish time: whether the reader's own sentence may say tonight. */
  finishedAt?: string | null | undefined;
  /** Who placed each square, for a person without the keystrokes, which say so themselves. */
  owners?: ReadonlyMap<number, string> | null | undefined;
}

export function Endgame(props: EndgameProps) {
  const { data, puzzle, members, reactions, reactionSet, onClock } = props;
  const { theme } = useTheme();
  const dark = theme === "dark";
  // Read once: the handover belongs to the mount that saw the finish.
  const [handover] = useState(props.handover);
  const [finishAt] = useState(props.finishAt);
  const { shows } = useEnding();
  const after = useFinishAfter(
    handover !== undefined,
    finishAt ?? null,
    props.tvInRoom === true,
  );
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
            reactions: play.keystrokes.reactions,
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
        : new EndgamePlayer(room, darkNow.current, (emoji, cell, count) =>
            send.current(emoji, cell, count),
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
  const [foldSlot] = useState(createWordFoldSlot);

  const form: EndgameForm =
    data.kind === "play" ? "play" : data.kind === "list" ? "list" : data.kind;

  // The titles (ENDGAME.md 5.9): the reveal after the last square, a ceremony on the finish seen
  // live, then the board resting with the earned squares glazed. A room opened finished plays
  // none by itself. A room with none, or an old one, is exactly as it was.
  const wireTitles =
    data.kind === "play" || data.kind === "list" ? data.titles : undefined;
  const titles = useMemo(() => sayTitles(wireTitles ?? []), [wireTitles]);
  const keystrokes = play?.keystrokes ?? null;
  const writers = useMemo(() => {
    if (keystrokes === null) return null;
    const out = new Map<number, string>();
    for (const ev of keystrokes.events)
      if (ev.first) out.set(ev.cell, ev.userId);
    return out;
  }, [keystrokes]);
  // Alone the name is never in doubt: one placer, or one member when no one's hand is known.
  const solo =
    writers === null ? roster.length <= 1 : new Set(writers.values()).size <= 1;
  const cast = useMemo(() => roster.map((m) => m.userId), [roster]);
  const nameOf = useCallback(
    (id: string) => people.nameOf(id) ?? Copy.common.someone,
    [people],
  );
  const reduced = useReducedMotion();
  const [revealing, setRevealing] = useState(true);
  const onRevealed = useCallback(() => setRevealing(false), []);
  const { onTitles } = props;
  useEffect(() => onTitles?.(revealing), [onTitles, revealing]);
  // The quiet phone hides the colours until its reveal is over (ENDGAME.md rulings 50 and 52):
  // the board, the log under it and, on a live finish with a TV in the room, the bloom.
  const [scene, setScene] = useState<Scene | null | undefined>(undefined);
  const live = handover !== undefined;
  const plain = plainBoard(
    scene,
    { live, tvInRoom: props.tvInRoom === true },
    !revealing,
  );
  // Watching them again: the clue list reads the titles at rest and plays them from the top; the
  // Marquee plays one title's moment alone (`only`).
  const [takes, setTakes] = useState(0);
  const [only, setOnly] = useState<number | null>(null);
  const playAgain = useCallback(
    (one?: number) => {
      player?.pause();
      setScene(undefined);
      setOnly(one ?? null);
      setRevealing(true);
      setTakes((n) => n + 1);
    },
    [player],
  );
  const playAll = useCallback(() => playAgain(), [playAgain]);
  const resting = useMemo<RestingTitles | null>(() => {
    const credits = restingCredits(titles, revealing, nameOf, people.colorOf);
    return credits === null
      ? null
      : { credits, play: playAll, playOne: playAgain };
  }, [titles, revealing, nameOf, people, playAll, playAgain]);
  const restGlaze = useMemo<RestGlaze | null>(
    () =>
      revealing || titles.length === 0
        ? null
        : {
            titles,
            letters: props.letters,
            colorOf: people.colorOf,
          },
    [revealing, titles, props.letters, people],
  );
  // The finish in a room with titles: the board turns to clay in the bloom's place (ruling 56),
  // until the stage covers it, or on a quiet phone until the reveal is over there.
  const [covered, setCovered] = useState(false);
  const onCover = useCallback(() => setCovered(true), []);
  const hold: FinishHold =
    scene?.role === "quiet"
      ? revealing
        ? "clay"
        : "glaze"
      : covered || (scene !== undefined && !revealing)
        ? "cover"
        : "clay";
  const finish =
    live && titles.length > 0
      ? (onSettled: (settled: boolean) => void) => (
          <KilnFinish
            puzzle={puzzle}
            letters={props.letters}
            writers={writers}
            colorOf={people.colorOf}
            titles={titles}
            reduced={reduced}
            hold={hold}
            onSettled={onSettled}
          />
        )
      : null;
  // What everyone was like (PERSONALITIES.md), once the ceremony is over on this page, or on the TV
  // for a quiet phone; and again after the titles are watched again.
  const wireSaid =
    data.kind === "play" || data.kind === "list"
      ? data.personalities
      : undefined;
  const said = useMemo(() => sayPersonalities(wireSaid ?? []), [wireSaid]);
  const { view: personalities, lighting } = usePersonalitiesState({
    people: said,
    self: props.selfId ?? null,
    owners: writers ?? props.owners ?? null,
    colorOf: people.colorOf,
    tonight: isTonight(props.finishedAt ?? null, new Date()),
    // Nobody's squares are lit unasked while the puzzle's ending plays.
    live: live && shows === "nothing",
    picked: props.picked ?? null,
    onTaken: props.onTaken,
  });
  // The Marquee: the titles as credits in the room's head once the ceremony is over (ruling 55),
  // standing through a replay of them.
  const credits = useMemo(
    () => restingCredits(titles, false, nameOf, people.colorOf) ?? [],
    [titles, nameOf, people],
  );
  const marquee =
    credits.length > 0 && (!revealing || takes > 0) ? (
      <Marquee
        credits={credits}
        onPlay={playAgain}
        playing={revealing ? only : null}
        arrive={live && takes === 0}
      />
    ) : null;
  const reveal = (
    <TitlesReveal
      key={takes}
      again={takes > 0}
      only={only}
      onCover={onCover}
      titles={titles}
      ready={data.kind !== "loading" && after.titlesFrom !== null}
      live={live}
      tvInRoom={props.tvInRoom === true}
      finishAt={after.titlesFrom}
      self={props.selfId ?? null}
      solo={solo}
      cast={cast}
      puzzle={puzzle}
      letters={props.letters}
      writers={writers}
      nameOf={nameOf}
      colorOf={people.colorOf}
      reduced={reduced}
      onDone={onRevealed}
      onScene={setScene}
    />
  );

  return (
    <RoomContext.Provider value={bits}>
      <EngineContext.Provider value={player}>
        <WordActionContext.Provider value={wordSlot}>
          <QuietContext.Provider value={quietSlot}>
            <WordFoldContext.Provider value={foldSlot}>
              <RestGlazeContext.Provider value={restGlaze}>
                <RestingTitlesContext.Provider value={resting}>
                  {props.head}
                  <EndingWords />
                  <EndgameRoom
                    form={form}
                    puzzle={puzzle}
                    letters={props.letters}
                    picks={data.kind === "list" ? data.picks : null}
                    solve={handover}
                    cursor={props.cursor}
                    initialClue={initialClue}
                    overlay={reveal}
                    waits={after.waits}
                    plain={plain}
                    quietFinish={live && props.tvInRoom === true}
                    finish={finish}
                    staged={titles.length > 0 && covered}
                    marquee={marquee}
                    next={revealing ? null : (props.next ?? null)}
                    personalities={revealing ? null : personalities}
                    lighting={lighting}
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
                </RestingTitlesContext.Provider>
              </RestGlazeContext.Provider>
            </WordFoldContext.Provider>
          </QuietContext.Provider>
        </WordActionContext.Provider>
      </EngineContext.Provider>
    </RoomContext.Provider>
  );
}

/** When the finish goes on where the puzzle ends with something (art/ending/show.ts): whether it waits for
 * that now, and the wall clock its titles count from, null while that is not known.
 *
 * On a page alone they follow what it played, or skipped. In a room with a TV every page counts from when
 * the whole ending is over there, so no phone says a title before the TV does. With no ending they count
 * from the finish as ever. */
function useFinishAfter(
  live: boolean,
  /** The finish of a page that caught up with it, and so does not play its ending. */
  caughtUpAt: number | null,
  tvInRoom: boolean,
): { readonly waits: boolean; readonly titlesFrom: number | null } {
  const { over, span } = useEnding();
  const inRoom = useEndingShow() !== null;
  // As it was at the finish: a TV that comes or goes since changes nothing of when.
  const [{ landedAt, withTv }] = useState(() => ({
    landedAt: Date.now(),
    withTv: tvInRoom,
  }));
  if (!inRoom || !live)
    return { waits: false, titlesFrom: caughtUpAt ?? landedAt };
  if (caughtUpAt !== null)
    return {
      waits: false,
      titlesFrom: span === null ? null : caughtUpAt + span,
    };
  return {
    waits: over === null,
    titlesFrom: !withTv ? over : span === null ? null : landedAt + span,
  };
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
