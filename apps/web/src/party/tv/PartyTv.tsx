// The party TV: a room shown big on a shared screen across a living room (`?party=1`). Stage's
// structure on Lamp's moonlit board: the layout recomposes for each phase (phase.ts), the board in
// one night composition, light and colour saying what is happening and words kept few and large.
// In the lobby and after the finish the board sits in the middle, words either side, the names and
// faces in a strip under it, and the lobby's QR in its corner. Mid-solve the screen is Roll call
// (SolveFrame.tsx): the roll of who is here and what they are on beside a large board, handing the
// screen to the open clues through a stall or while the room asks for them (PROTOCOL.md §9b), and
// seating the join code as the roll's last place when the room turns it on. A face and its word
// are lit while their person typed or moved in the last minute (activity.ts).
//
// Crosstopher (beats.ts): Front row, his render made for the TV, greets the room in the lobby in
// the board's cool light and sees it out at the finish in its gold (FrontRow.tsx); between, he is
// the flat mark, asleep, blinking when someone joins and dozing through a stall, waking when typing
// picks up again. The first time the solve screen switches for a reason in a room, a short line
// says why (SwitchToast.tsx).
//
// Once the room is solved and someone in it presses play, the TV screens the replay with the room
// (screening.ts) as a Page (ScreeningPage.tsx): the board on the left, the clock, who moved it and
// the subtitle beside it, the cast key along the foot; a word a member shows lifts in place and
// the column turns into Story's page for it, the phone's own. Front row sees the room out at the
// end. A paired TV hands the screening in (TvApp.tsx); a member's `?party=1` screen has none and
// rests on the finished board, where a shown word still lifts with its finished answer.
//
// The room's reactions land on whichever board stands, as the phones draw them, larger and
// longer (TvStickers.tsx), under a word a member lifts.
//
// It reads only what the store already carries, as the solve screen does, and writes nothing: no
// key handler, no cursor relay, no reaction, so the screen that watches a solve can never nudge it. The pure
// decisions (the phase, the strip, the words outlined, when he blinks or dozes, the frame) live in
// their own tested modules; this file reads the store, keeps time and places what they return.
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties } from "react";
import { renderSVG } from "uqr";
import { Copy } from "@crossy/copy/web";
import type { Cursor } from "@crossy/protocol";
import type { GameStore } from "../../store/gameStore";
import type { Puzzle } from "../../domain/types";
import { buildShareUrl } from "../../domain/invite";
import { createRoomShareLink } from "../../share/solvedShare";
import {
  JOIN_BEAT_MS,
  JoinWatch,
  headerBlink,
} from "../../crosstopher/joinBlink";
import { spotlight } from "../../crosstopher/spotlight";
import {
  RECONNECT_OVERLAY_GRACE_MS,
  useDelayedFlag,
} from "../../hooks/useDelayedFlag";
import { HandsProvider } from "../../grid/hands";
import { EndingPlay } from "../../art/ending/EndingBoard";
import { EndingLayer } from "../../art/ending/EndingLayer";
import {
  EndingWords,
  useEnding,
  useEndingShow,
} from "../../art/ending/EndingProvider";
import { proposalLine } from "../../ui/checkVote/voteView";
import { useSays } from "../../ui/fullBoard/useSays";
import { formatDuration, useRoomClockSeconds } from "../../ui/gameTime";
import { Logo } from "../../ui/primitives";
import { visibleCheckMarks } from "../../ui/roomActions";
import { useRoomHands } from "../../ui/roomHands";
import { connectionLine, roomTitle } from "../../ui/roomLines";
import { useReducedMotion } from "../../ui/settings/useReducedMotion";
import { useWakeLock } from "../../ui/useWakeLock";
import { usePartySound } from "../sound/usePartySound";
import { sayPersonalities } from "../../endgame/personalities/reader";
import type { WirePersonality } from "../../endgame/personalities/reader";
import { sayTitles } from "../../endgame/titles/reader";
import type { WireTitle } from "../../endgame/titles/reader";
import { KilnFinish } from "../../endgame/titles/KilnFinish";
import { coverAt } from "../../endgame/titles/light";
import { RevealStage } from "../../endgame/titles/RevealStage";
import { sceneFor } from "../../endgame/titles/scene";
import { useReveal } from "../../endgame/titles/useReveal";
import "../../endgame/titles/reveal.css";
import {
  blinksOnJoin,
  crosstopherFor,
  frontRowLight,
  stallDim,
  wakes,
} from "./beats";
import { Finale } from "./Finale";
import { FinishBoard } from "./FinishBoard";
import { Footlights } from "./Footlights";
import { FrontRow } from "./FrontRow";
import { boardBox, joinShown, spacedCode } from "./layout";
import { Lifted, useWordShow } from "./LiftedWord";
import { LiveBoard } from "./LiveBoard";
import { partyProgress } from "./partyProgress";
import { PeopleStrip } from "./PeopleStrip";
import { ScreeningBoard } from "./ScreeningBoard";
import { ScreeningPage } from "./ScreeningPage";
import { moverWords, screeningShot, shownWordLines } from "./screening";
import {
  useFollowerView,
  useScreenSnapshot,
  useWordWatch,
} from "./useScreening";
import type { TvScreening } from "./useScreening";
import {
  FINISH_MS,
  noteLetter,
  quietFrom,
  stallMs,
  tvBloom,
  tvPhase,
} from "./phase";
import type { TvPhase } from "./phase";
import {
  FINISH_CAP,
  STRIP_CAP,
  castOf,
  herePeople,
  roomCredits,
  strip,
} from "./strip";
import { NO_ACTIVITY, activeAt, cursorMoves, noteActive } from "./activity";
import type { Activity } from "./activity";
import { openClues, solveMode } from "./openClues";
import { litClues, rollRows } from "./roll";
import { SolveFrame } from "./SolveFrame";
import { SwitchToast } from "./SwitchToast";
import { TvStickers, useTvReactions } from "./TvStickers";
import { TV_FLARE_MS, TvCall, tvBoardFlare } from "./TvCall";
import { useRoomFlare } from "../../flare/useRoomFlare";
import { tvColor } from "./tvColor";
import { EMPTY_MEMORY, newestWords, noteFill } from "./words";
import "./tv.css";

/** The lobby's board waits a little below full light for the first letter. */
const LOBBY_DIM = 0.85;
/** The flat mark's size, in TV units. */
const MARK_UNITS = 3.4;

export function PartyTv({
  store,
  puzzle,
  gameId = null,
  code,
  name,
  onExit,
  onLeaveTv,
  screening = null,
  note = null,
  solvedShareLink,
  titles: projectorTitles,
  personalities: projectorPersonalities,
}: {
  store: GameStore;
  puzzle: Puzzle;
  /** The room's game id: what the TV has explained in it is remembered per room across a reload. */
  gameId?: string | null;
  code: string | null;
  name: string | null;
  /** The room's replay, on a paired TV with the play log; null rests on the finished board. */
  screening?: TvScreening | null;
  /** A line about the TV's own connection, when it has one to say. */
  note?: string | null;
  /** Leave party mode, back to the interactive game. Undefined on a TV opened straight from a
   * ?party link with nowhere in-app to return; the control only renders when set. */
  onExit?: () => void;
  /** A paired TV takes the room off itself, from its row of controls (Footlights.tsx); false if it
   * could not. Set only on a paired TV, which has no room of its own to go back to. */
  onLeaveTv?: () => Promise<boolean>;
  /** Mints the solve's share link (`POST /games/{id}/share`): a member's projector has one, a
   * paired TV never does (a seat reaches no share link, §12b). A solved room offers that link in
   * the lobby's corner, as the share popover does. */
  solvedShareLink?: (() => Promise<string>) | undefined;
  /** The room's titles on a member's projector, read with the member's bearer; a paired TV has
   * them in its screening. */
  titles?: readonly WireTitle[] | undefined;
  /** What everyone was like, read the same way (PERSONALITIES.md). */
  personalities?: readonly WirePersonality[] | undefined;
}) {
  // The screen is meant to stay lit for hours.
  useWakeLock(true);
  const version = useSyncExternalStore(
    store.subscribe,
    store.getVersion,
    store.getVersion,
  );
  const reduced = useReducedMotion();
  const unit = useTvUnit();
  // Said for as long as it is so: nobody at a TV can press anything (design/check-vote/UX.md U12).
  const fullAndWrong = useSays(store, puzzle);

  // The room's quiet, from when this TV began watching (phase.ts): a stall waits longer on a
  // bigger grid, and only sustained typing hands the board back after one.
  const stall = stallMs(puzzle.cols, puzzle.rows);
  const [quiet, setQuiet] = useState(() => quietFrom(Date.now()));
  const [memory, setMemory] = useState(EMPTY_MEMORY);
  // Each person's last letter or move, for the activity glow (activity.ts).
  const [activity, setActivity] = useState<Activity>(NO_ACTIVITY);
  useEffect(
    () =>
      store.subscribeLiveFill((f) => {
        const at = Date.now();
        const by = store.writerOf(f.cell);
        // The store relays a fill before it takes the frame's firstFillAt.
        const started = store.firstFillAt !== null || f.before.size > 0;
        setQuiet((q) => noteLetter(q, at, started, stall));
        setMemory((m) =>
          noteFill(m, { cell: f.cell, by, filled: f.filled }, at),
        );
        if (by !== null) setActivity((a) => noteActive(a, by, at));
      }),
    [store, stall],
  );
  // A cursor that moves is a moment of its person's. The store keeps one map and changes it in
  // place, so the reading before is a copy.
  const cursorsBefore = useRef<ReadonlyMap<string, Cursor> | null>(null);
  useEffect(() => {
    const now = new Map(store.cursors);
    const moved = cursorMoves(cursorsBefore.current, now);
    cursorsBefore.current = now;
    if (moved.length === 0) return;
    const at = Date.now();
    setActivity((a) => moved.reduce((acc, id) => noteActive(acc, id, at), a));
  }, [store, version]);

  // A finish this TV heard land live (the store knows its final square only then). Read in
  // render, once, so the first finished frame is already the finish and never a flash of rest.
  const finishSeen = useRef<number | null>(null);
  if (
    finishSeen.current === null &&
    store.status === "completed" &&
    store.finalCell !== null
  )
    finishSeen.current = Date.now();
  // What the puzzle ends with plays over the solve as it stood, and only then is this screen the finish
  // (art/ending/show.ts). Nobody holds a TV, so nothing here skips it.
  const ending = useEnding();
  const endingShow = useEndingShow();
  const completed = store.status === "completed";
  useEffect(() => {
    if (completed) endingShow?.begin(finishSeen.current, false);
  }, [endingShow, completed]);
  const waits =
    finishSeen.current !== null && endingShow !== null && ending.over === null;
  const finishSeenAt =
    finishSeen.current === null || endingShow === null
      ? finishSeen.current
      : ending.over;

  const now = useNow(
    finishSeenAt !== null && Date.now() - finishSeenAt < FINISH_MS ? 100 : 1000,
  );

  // Letters as they stand (INV-10's composite, as the solve screen paints them) and who wrote each.
  // Which of those letters are pencil (D33), graphite on the board and in the clues' squares.
  const { fills, writers, pencil } = useMemo(() => {
    void version;
    const f = new Map<number, string>();
    const w = new Map<number, string>();
    const p = new Set<number>();
    for (let cell = 0; cell < puzzle.cols * puzzle.rows; cell += 1) {
      const value = store.renderValue(cell);
      if (value === null) continue;
      f.set(cell, value);
      if (store.renderPencil(cell)) p.add(cell);
      const by = store.writerOf(cell);
      if (by !== null) w.set(cell, by);
    }
    return { fills: f, writers: w, pencil: p };
  }, [store, version, puzzle]);

  const phase = waits
    ? "solving"
    : tvPhase({
        status: store.status,
        started: store.firstFillAt !== null || fills.size > 0,
        voteOpen: store.checkVote !== null,
        quiet,
        stallMs: stall,
        finishSeenAt,
        now,
      });
  // Mid-solve: Roll call, or the open clues through a stall or while the room asks for them.
  const options = store.screenOptions;
  // An ending needs the board.
  const mode = solveMode(phase, options.openClues && !waits, fullAndWrong);
  // The open clues carry no board, so only the lobby and a stall dim it.
  const dim =
    phase === "lobby"
      ? LOBBY_DIM
      : phase === "stall"
        ? stallDim(now - quiet.lastAt, stall, reduced)
        : 1;

  useCrosstopherBeats(store, waits ? "finish" : phase, reduced);
  const reactions = useTvReactions(store, puzzle);
  // A call to the room (design/solve/FLARE.md F19): every one the seat receives, held about 8 s.
  // The TV is never a caller, so none is its own, and its board is always on screen.
  const flare = useRoomFlare({
    store,
    puzzle,
    boardShown: true,
    reduced,
    holdMs: TV_FLARE_MS,
  });
  const call =
    flare.shown !== null && flare.phase !== null
      ? { shown: flare.shown, phase: flare.phase }
      : null;
  const stickers = (
    <TvStickers puzzle={puzzle} reactions={reactions} reduced={reduced} />
  );
  const sound = usePartySound(store, puzzle, phase, reduced);

  const people = store.participants;
  const colorOf = useMemo(() => {
    const byId = new Map(people.map((p) => [p.userId, p.color]));
    return (userId: string | null): string => {
      const wire = userId === null ? undefined : byId.get(userId);
      // Someone the roster no longer holds is drawn in a neutral, never another's colour.
      return wire === undefined ? "var(--tv-subtle)" : tvColor(wire);
    };
  }, [people]);
  // The roster's night colours, the darker lifted for the TV (tvColor.ts).
  const onNight = useMemo(() => (wireColor: string) => tvColor(wireColor), []);
  // The letters written by hand (D54), each in its writer's colour: nobody is at this screen whose own is ink.
  const hands = useRoomHands(
    store,
    version,
    puzzle.cols * puzzle.rows,
    colorOf,
  );
  const cast = useMemo(
    () => castOf(people, store.selfUserId),
    [people, store.selfUserId],
  );

  const here = useMemo(
    () => herePeople(people, store.selfUserId).map((p) => p.userId),
    [people, store.selfUserId],
  );
  // The titles' cast: the whole room, here or gone, never who is connected right now (strip.ts).
  const credits = useMemo(
    () => roomCredits(people, store.selfUserId),
    [people, store.selfUserId],
  );
  const words = useMemo(() => {
    void version;
    return phase === "solving" || phase === "vote" || phase === "stall"
      ? newestWords(puzzle, here, store.cursors, memory)
      : [];
  }, [phase, puzzle, here, store, version, memory]);

  const writerSet = useMemo(() => new Set(writers.values()), [writers]);
  // The activity glow: a word and its face are lit while their person typed or moved in the last
  // minute; after that the word rests to a faint outline and the face goes unlit.
  const lit = activeAt(activity, now);
  const activeWords = new Set(
    words.filter((w) => lit.has(w.userId)).map((w) => w.userId),
  );
  const resting = new Set(
    words.filter((w) => !lit.has(w.userId)).map((w) => w.userId),
  );
  // What everyone was like (PERSONALITIES.md): everyone who placed a square is in the strip then, the
  // few whose letters were all typed over since among them.
  const wirePersonalities =
    screening?.personalities ?? projectorPersonalities ?? NO_PERSONALITIES;
  const personalities = useMemo(
    () =>
      new Map(
        sayPersonalities(wirePersonalities).map((p) => [p.userId, p.name]),
      ),
    [wirePersonalities],
  );
  const row = strip(
    {
      phase,
      participants: people,
      selfUserId: store.selfUserId,
      active: activeWords,
      writers:
        personalities.size === 0
          ? writerSet
          : new Set([...writerSet, ...personalities.keys()]),
      vote: store.checkVote,
    },
    personalities.size === 0 ? STRIP_CAP : FINISH_CAP,
  );

  const markedPuzzle = useMemo(() => {
    void version;
    return {
      ...puzzle,
      wrong: visibleCheckMarks(store.checkedWrongCells, store.overlay),
    };
  }, [puzzle, store, version]);

  const progress = useMemo(
    () =>
      partyProgress(
        puzzle.acrossClues,
        puzzle.downClues,
        new Set(fills.keys()),
      ),
    [puzzle, fills],
  );
  const elapsed = useRoomClockSeconds({
    firstFillAt: store.firstFillAt,
    completedAt: store.completedAt,
    abandonedAt: store.abandonedAt,
    stats: store.stats,
  });

  const live = store.sync === "live" || store.sync === "connecting";
  const showReconnect = useDelayedFlag(!live, RECONNECT_OVERLAY_GRACE_MS);

  const box = boardBox(puzzle.cols, puzzle.rows);
  const solved = completed && !waits;
  const title = roomTitle(name, puzzle.cols, puzzle.rows);

  // With no screening, a word a member shows still rises out of the finished board.
  const watch = useWordWatch(
    solved && screening === null ? store : null,
    reduced,
  );
  const follow = useFollowerView(screening?.follower ?? watch);
  const replay = useScreenSnapshot(screening?.player ?? null);
  const shot =
    solved && follow !== null && replay !== null
      ? screeningShot(follow, replay)
      : null;
  const nameOf = (id: string): string | null =>
    people.find((p) => p.userId === id)?.displayName ?? null;
  const mover = moverWords(follow?.line ?? null, nameOf);
  // A word a member shows the room (Lifted): it rises out of the screening's board, its clue the
  // one subtitle, its name and who showed it on the left. A TV with no screening, or out of date,
  // lifts it out of the finished board with its finished answer.
  const shownWord = solved
    ? shownWordLines(puzzle, follow?.shown ?? null, nameOf)
    : null;
  // The shown word's one clock: its rise, its tries, its rows and its tape (LiftedWord.tsx).
  const show = useWordShow({
    shown: solved ? (follow?.shown ?? null) : null,
    puzzle,
    player: shot !== null ? (screening?.player ?? null) : null,
    finished: { letters: fills, writers, hands },
    reduced,
  });
  const subtitle =
    shownWord !== null
      ? shownWord.subtitle
      : shot === "playing" || shot === "paused"
        ? (replay?.subtitle ?? "")
        : null;

  // The screening's end is the finish again: Front row, in gold, sees the room out.
  const him =
    shot === null
      ? crosstopherFor(phase)
      : shot === "end"
        ? "front-row"
        : "mark";
  const light =
    shot === "end"
      ? "gold"
      : frontRowLight(
          phase,
          finishSeenAt === null ? 0 : now - finishSeenAt,
          reduced,
        );
  const bloom = tvBloom(finishSeenAt, now, reduced);

  // The titles (ENDGAME.md 5.9): on a finish this TV saw land, it stages the reveal big, after the
  // bloom, on the clock every phone in the room keeps from the same finish. Then the finished board
  // rests with the earned squares glazed. A room with none rests as it always has.
  const wireTitles: readonly WireTitle[] =
    screening?.titles ?? projectorTitles ?? NO_TITLES;
  const titles = useMemo(() => sayTitles(wireTitles), [wireTitles]);
  const sawFinish = finishSeenAt !== null;
  const scene = useMemo(
    () =>
      titles.length === 0
        ? null
        : sceneFor({
            surface: "tv",
            live: sawFinish,
            tvInRoom: true,
            solo: writerSet.size <= 1,
          }),
    [titles, sawFinish, writerSet],
  );
  const nameOrUnknown = (id: string): string =>
    nameOf(id) ?? Copy.common.someone;
  const run = useReveal({
    titles,
    scene,
    startMs: finishSeenAt ?? 0,
    solo: writerSet.size <= 1,
    cast: credits,
    nameOf: nameOrUnknown,
  });
  // A member pressing play hands the screen to the screening.
  const revealing = run !== null && !run.done && shot === null;
  const restGlaze =
    titles.length > 0 && (scene === null || run?.done === true)
      ? { titles, letters: fills, colorOf }
      : null;
  // The names are up: the ceremony is over here, or the finish has done drawing where there is none.
  const namesUp =
    solved &&
    (scene === null
      ? phase === "rest" && bloom === "gone"
      : run?.done === true || shot !== null);
  // The finish with titles to stage: the board turns to clay in the bloom's place (ENDGAME.md
  // ruling 56), until the stage's curtain covers it.
  const clay =
    scene !== null &&
    sawFinish &&
    shot === null &&
    (run === null || (!run.done && run.t < coverAt(run.seq)));

  const proposer = store.checkVote?.by;
  const proposerName =
    people.find((p) => p.userId === proposer)?.displayName.trim() || null;

  const head = (
    <div className="tv-head-row">
      <span className="tv-mark">
        <Logo size={unit * MARK_UNITS} withName={false} />
      </span>
      <h1 className="tv-title" data-size="small">
        {title}
      </h1>
    </div>
  );
  const solving = mode !== null && !solved && shot === null;
  const litNow = solving
    ? litClues(puzzle, words, row.members, activity, lit)
    : [];
  const joinCode =
    solving && options.joinCode ? (options.inviteCode ?? code) : null;
  const solveFrame = solving ? (
    <SolveFrame
      mode={mode}
      reduced={reduced}
      store={store}
      puzzle={markedPuzzle}
      fills={fills}
      pencil={pencil}
      words={words}
      resting={resting}
      colorOf={colorOf}
      onNight={onNight}
      rows={rollRows(row.members, litNow)}
      extra={row.extra}
      lit={litNow}
      open={openClues(puzzle, fills)}
      head={head}
      clock={formatDuration(elapsed)}
      progress={Copy.party.progress({
        solved: progress.solved,
        total: progress.total,
      })}
      note={showReconnect ? connectionLine(store.sync) : null}
      say={
        phase === "vote"
          ? proposalLine({ self: false, name: proposerName })
          : fullAndWrong
            ? Copy.check.full.notRight
            : null
      }
      joinCode={joinCode}
      stickers={
        <>
          <EndingPlay puzzle={puzzle} letters={fills} />
          <EndingLayer puzzle={puzzle} letters={fills} />
          {stickers}
        </>
      }
      call={call}
      reactions={reactions}
    />
  ) : null;

  // The screening as a Page (ScreeningPage.tsx): the board left, the screening's side or a shown
  // word's Story beside it, the cast key along the foot. A word shown with the replay run out to
  // its end is the Page too, until it has gone back down; then Front row sees the room out.
  const page =
    shot !== null &&
    (shot !== "end" || show !== null) &&
    screening !== null &&
    replay !== null ? (
      <ScreeningPage
        puzzle={puzzle}
        title={title}
        unit={unit}
        player={screening.player}
        replay={replay}
        shot={shot === "playing" ? "playing" : "paused"}
        mover={mover}
        show={show}
        lines={shownWord}
        cast={cast}
        colorOf={colorOf}
        stickers={stickers}
        reduced={reduced}
      />
    ) : null;

  const room = (
    <div
      className="tv"
      data-theme="dark"
      data-phase={phase}
      data-screening={shot ?? undefined}
      data-word={shownWord !== null || undefined}
      data-mode={solving ? mode : undefined}
      style={{ "--tv-dim": dim } as CSSProperties}
    >
      <EndingWords />
      {solveFrame ?? page ?? (
        <div className="tv-stage">
          <div
            className="tv-side tv-left"
            style={
              {
                height: `calc(var(--u) * ${box.h})`,
                "--tv-column": box.h,
              } as CSSProperties
            }
          >
            {him === "front-row" ? (
              <div className="tv-head">
                <FrontRow
                  light={light}
                  enter={phase === "finish" || shot === "end"}
                />
                <h1 className="tv-title">{title}</h1>
              </div>
            ) : (
              <div className="tv-head-row">
                <span className="tv-mark">
                  <Logo size={unit * MARK_UNITS} withName={false} />
                </span>
                <h1 className="tv-title" data-size="small">
                  {title}
                </h1>
              </div>
            )}
            {phase === "vote" && (
              <p className="tv-say" aria-live="polite">
                {proposalLine({ self: false, name: proposerName })}
              </p>
            )}
            {/* A call before the first letter: the lobby's board lights it, and the caller is
                named here, beside it (F19). */}
            {call !== null && !solved && (
              <div className="tv-call-lobby">
                <TvCall
                  key={call.shown.key}
                  shown={call.shown}
                  phase={call.phase}
                  colorOf={colorOf}
                  squares={null}
                />
              </div>
            )}
            {shownWord !== null && (
              <div className="tv-word-tag" aria-live="polite">
                <div className="tv-word-label">{shownWord.label}</div>
                <div className="tv-word-by">{shownWord.by}</div>
              </div>
            )}
            <span />
          </div>

          <div
            className="tv-board"
            style={{
              width: `calc(var(--u) * ${box.w})`,
              height: `calc(var(--u) * ${box.h})`,
            }}
          >
            {shot !== null && screening !== null ? (
              <>
                <ScreeningBoard
                  player={screening.player}
                  puzzle={puzzle}
                  colorOf={colorOf}
                />
                {stickers}
                {show !== null && (
                  <Lifted
                    show={show}
                    puzzle={puzzle}
                    box={box}
                    colorOf={colorOf}
                    reduced={reduced}
                  />
                )}
              </>
            ) : solved ? (
              <>
                <FinishBoard
                  puzzle={puzzle}
                  letters={fills}
                  writers={writers}
                  colorOf={colorOf}
                  bloom={bloom}
                  glaze={restGlaze}
                  finish={
                    clay ? (
                      <KilnFinish
                        puzzle={puzzle}
                        letters={fills}
                        writers={writers}
                        colorOf={colorOf}
                        titles={titles}
                        reduced={reduced}
                        hold="clay"
                        onSettled={noop}
                      />
                    ) : null
                  }
                />
                {/* The board stands elsewhere for the finish, and what it ended as goes there. */}
                <EndingLayer puzzle={puzzle} letters={fills} />
                {stickers}
                {show !== null && (
                  <Lifted
                    show={show}
                    puzzle={puzzle}
                    box={box}
                    colorOf={colorOf}
                    reduced={reduced}
                  />
                )}
              </>
            ) : (
              <>
                <LiveBoard
                  store={store}
                  puzzle={markedPuzzle}
                  fills={fills}
                  pencil={pencil}
                  words={words}
                  colorOf={colorOf}
                  flare={
                    call === null
                      ? null
                      : tvBoardFlare(call.shown, call.phase, colorOf)
                  }
                />
                {stickers}
              </>
            )}
          </div>

          <div
            className="tv-side tv-right"
            style={{ height: `calc(var(--u) * ${box.h})` }}
          >
            {(shot === "playing" || shot === "paused") && replay !== null ? (
              <div
                className="tv-screening-side"
                data-row={replay.row}
                data-state={shot}
              >
                <div className="tv-clock">
                  {formatDuration(replay.clockSeconds)}
                </div>
                {shot === "paused" && (
                  <div className="tv-paused">{Copy.party.screening.paused}</div>
                )}
                {mover !== null && (
                  <div className="tv-line tv-mover" aria-live="polite">
                    {mover}
                  </div>
                )}
              </div>
            ) : phase === "finish" || phase === "rest" ? (
              <div
                className="tv-solved-block"
                data-enter={phase === "finish" || undefined}
              >
                {solved && (
                  <div className="tv-solved">
                    {Copy.completion.solved({
                      company: writerSet.size > 1 ? "together" : "solo",
                    })}
                  </div>
                )}
                <div className="tv-clock" data-size="large">
                  {formatDuration(elapsed)}
                </div>
              </div>
            ) : phase === "lobby" ? (
              <span />
            ) : (
              <div>
                <div className="tv-clock">{formatDuration(elapsed)}</div>
                <div className="tv-line">
                  {Copy.party.progress({
                    solved: progress.solved,
                    total: progress.total,
                  })}
                </div>
                {showReconnect && (
                  <div className="tv-note" aria-live="polite">
                    {connectionLine(store.sync)}
                  </div>
                )}
              </div>
            )}
            {joinShown(phase) ? (
              <Join code={code} />
            ) : solved && phase === "rest" && solvedShareLink !== undefined ? (
              <SolvedShare code={code} mint={solvedShareLink} />
            ) : (
              <span />
            )}
          </div>

          {subtitle !== null ? (
            <p
              className="tv-subtitle"
              data-word={shownWord !== null || undefined}
              aria-live="polite"
            >
              {subtitle}
            </p>
          ) : (
            <PeopleStrip
              members={row.members}
              extra={row.extra}
              colorOf={onNight}
              said={namesUp && personalities.size > 0 ? personalities : null}
            />
          )}
        </div>
      )}

      <SwitchToast
        view={{
          phase,
          // The last letter is no reason to say why the clues made way.
          mode: solving && !waits ? mode : null,
          option: options.openClues,
        }}
        room={gameId}
        reduced={reduced}
      />

      {shot === "end" && <Finale />}

      {revealing && (
        <RevealStage
          seq={run.seq}
          t={run.t}
          reduced={reduced}
          form="tv"
          self={null}
          puzzle={puzzle}
          letters={fills}
          writers={writers}
          nameOf={nameOrUnknown}
          colorOf={colorOf}
          titles={titles}
        />
      )}

      {note !== null && (
        <p className="tv-notice" aria-live="polite">
          {note}
        </p>
      )}

      <Footlights
        sound={sound}
        exit={
          onLeaveTv !== undefined
            ? { kind: "tv", onLeave: onLeaveTv }
            : onExit !== undefined
              ? { kind: "party", onExit }
              : null
        }
      />
    </div>
  );
  return <HandsProvider value={hands}>{room}</HandsProvider>;
}

/** The lobby's corner: the QR that joins the room as a solver (the host's Share link, byte for
 * byte), what to do with it, and the code to type instead. */
function Join({ code }: { code: string | null }) {
  const url = useMemo(() => buildShareUrl({ code }), [code]);
  const markup = useMemo(() => (url === null ? null : qrMarkup(url)), [url]);
  if (markup === null)
    return <p className="tv-join-hint">{Copy.party.qr.noLink}</p>;
  return (
    <div className="tv-join">
      <div
        role="img"
        aria-label={Copy.room.share.qr}
        className="tv-qr"
        dangerouslySetInnerHTML={{ __html: markup }}
      />
      <div className="tv-join-title">{Copy.party.qr.title}</div>
      <div className="tv-join-hint">{Copy.party.qr.hint}</div>
      {code !== null && <div className="tv-code">{spacedCode(code)}</div>}
    </div>
  );
}

/** A solved room's corner: the QR of the solve's share link and what it is for, in place of the
 * lobby's Scan to join (solvedShare.ts: the link the share popover holds; until the mint lands
 * the white tile stands blank). */
function SolvedShare({
  code,
  mint,
}: {
  code: string | null;
  mint: () => Promise<string>;
}) {
  const link = useMemo(() => {
    const room = buildShareUrl({ code });
    return room === null ? null : createRoomShareLink(room, mint);
  }, [code, mint]);
  useEffect(() => link?.warm(), [link]);
  const current = useSyncExternalStore(
    link?.subscribe ?? NO_SUBSCRIBE,
    () => link?.current() ?? null,
    () => link?.current() ?? null,
  );
  const markup = useMemo(
    () => (current === null ? "" : qrMarkup(current)),
    [current],
  );
  if (link === null) return <span />;
  return (
    <div className="tv-join" data-solved>
      <div
        role="img"
        aria-label={Copy.room.share.solved.qr}
        className="tv-qr"
        dangerouslySetInnerHTML={{ __html: markup }}
      />
      <div className="tv-join-title">{Copy.party.qr.solved.title}</div>
      <div className="tv-join-hint">{Copy.party.qr.solved.hint}</div>
    </div>
  );
}

const NO_SUBSCRIBE = (): (() => void) => () => {};
const noop = (): void => {};
const NO_TITLES: readonly WireTitle[] = [];
const NO_PERSONALITIES: readonly WirePersonality[] = [];

/** A QR of `url`: dark modules on the white plate tv.css gives it, whatever the ground. */
function qrMarkup(url: string): string {
  return renderSVG(url, {
    ecc: "M",
    border: 2,
    whiteColor: "transparent",
    blackColor: "currentColor",
  });
}

/**
 * His beats between the bookends, on the flat mark (the header mark's own beat: eyes open, blink
 * once, close, about a second). A join blinks him (crosstopher/joinBlink.ts decides who counts: not
 * the TV, not a reconnect, close joins as one); the letter that ends a stall wakes him. One moment
 * at a time (crosstopher/spotlight.ts). Never under Reduce Motion or in a hidden tab.
 */
function useCrosstopherBeats(
  store: GameStore,
  phase: TvPhase,
  reduced: boolean,
): void {
  const state = useRef({ phase, reduced });
  state.current = { phase, reduced };

  useEffect(() => {
    const watch = new JoinWatch();
    return store.subscribePresence((p) => {
      const at = performance.now();
      const { phase: now, reduced: still } = state.current;
      const quiet = still || document.hidden || !blinksOnJoin(now);
      if (
        watch.see(p, { self: store.selfUserId, at, quiet }) &&
        spotlight.take(at, JOIN_BEAT_MS, "join", () => headerBlink.cut())
      )
        headerBlink.fire();
    });
  }, [store]);

  const before = useRef(phase);
  useEffect(() => {
    const was = before.current;
    before.current = phase;
    if (!wakes(was, phase) || reduced || document.hidden) return;
    if (
      spotlight.take(performance.now(), JOIN_BEAT_MS, "join", () =>
        headerBlink.cut(),
      )
    )
      headerBlink.fire();
  }, [phase, reduced]);
}

/** The wall clock, re-read every `ms`. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/** One TV unit in px (tv.css `--u`), for what takes a pixel size: the flat mark. */
function useTvUnit(): number {
  const read = (): number =>
    typeof window === "undefined"
      ? 16
      : Math.min(window.innerWidth / 120, window.innerHeight / 67.5);
  const [unit, setUnit] = useState(read);
  useEffect(() => {
    const onResize = (): void => setUnit(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return unit;
}
