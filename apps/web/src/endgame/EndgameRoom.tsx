// The finished room in the solving room's own frame (solveLayout/SolveFrame.tsx), so nothing the
// solve placed moves:
//
//   the band     the chosen clue's (the clue bar on a phone), naming the word the board lights
//   the stage    the board where it stood while solving; under it the tray's row, held once the
//                tray has gone, where the titles' credits stand
//   the column   beside the board, or under it in an upright window: Paper or Story, one frame
//   the side     the board's other side, in a window with the room: every clue (CluePage.tsx)
//
// On a phone the column takes the space under the board, where the tray and the keyboard were.
//
// The clue list: the bar's clue circle (and on a phone the clue bar) opens it as a third page of
// the column, after Paper and Story, in their frame (CluePage.tsx). Each row hangs the time its
// word was finished, its clue, the word as it stood and how many wrong letters it took; a chosen
// row opens that word's Story (clueList.ts). Nothing rises over the board.
//
// The handover, on a finish seen live: the solve as it stood (its grid, its rail, the tray and,
// on a phone, the keyboard) stays on top, unchanged, until the endgame is drawn under it, then
// fades out over HANDOVER_MS while the column fades in. Opacity only, so Reduce Motion keeps it,
// shorter; nothing slides or scales. What the puzzle ends with plays over that solve, and the solve
// stays until it is over (art/ending/). Today's completion drawing starts as the solve lifts and
// lifts off the endgame's board at its settle beat (bloom.ts), and the last board of a strip goes from
// over it as it draws in. A room opened finished has neither.
//
// A finish typed on a wide screen's own keys (design/solve/FRAME.md W8) had its board over them. The board
// stays there, with the keys' room under it free and the story down to the window's foot, and takes the
// finished room's place once: under the titles' stage, or as a room with no titles is first played.
import type { CSSProperties, ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Copy } from "@crossy/copy/web";
import { EndingPlay, EndingRest } from "../art/ending/EndingBoard";
import { useEnding, useEndingUp } from "../art/ending/EndingProvider";
import { SkipEnding } from "../art/ending/SkipEnding";
import { EndingLayer } from "../art/ending/EndingLayer";
import type { Clue, Puzzle } from "../domain/types";
import { ReactionTray, TRAY_ROW } from "../reactions/ReactionTray";
import { ClueBar, ClueStrip } from "../ui/Clues";
import { LIFT_MS, bloomPlain, bloomStart, bloomStep } from "./bloom";
import type { BloomPhase } from "./bloom";
import { EndgameBoard } from "./EndgameBoard";
import { SolveFrame, shapeOf, useFrameState } from "../solveLayout/SolveFrame";
import { EndgameColumn, EndgameSide, PlainSide } from "./EndgameColumn";
import { ListBoard } from "./EndgameList";
import { pageFrom } from "./pager";
import type { EndgamePlayer } from "./player";
import { useMaybeEngine, useSnap } from "./playerContext";
import { plainPeople } from "./people";
import { RoomContext, useRoomBits } from "./roomBits";
import type { RoomBits, SolveHandover } from "./roomBits";
import { usePageQuiet } from "./pageQuiet";
import {
  LightContext,
  NO_LIGHT,
  PersonalitiesContext,
  useLight,
} from "./personalities/usePersonalities";
import type {
  Lighting,
  PersonalitiesView,
} from "./personalities/usePersonalities";
import { StageBoard } from "./StageBoard";
import type { StageBoardApi } from "./StageBoard";
import { GlazedRest, useRestGlaze } from "./titles/GlazedRest";
import { useEndgameKeys } from "./useEndgameKeys";
import type { WirePick } from "./wire";

import type { EndgameForm } from "./roomBits";

const DESKTOP = "(min-width: 48rem)";
const subscribeWide = (notify: () => void): (() => void) => {
  const q = window.matchMedia(DESKTOP);
  q.addEventListener("change", notify);
  return () => q.removeEventListener("change", notify);
};
export function useDesktop(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(DESKTOP).matches,
    () => true,
  );
}

/** The handover's one fade, in ms. Reduce Motion shortens it in CSS. */
export const HANDOVER_MS = 240;

type Handover = "solve" | "fading" | "done";

/** The solve stays on top, as it stood, until the endgame is drawn under it; then it fades. */
function useHandover(has: boolean, ready: boolean): Handover {
  const [phase, setPhase] = useState<Handover>(has ? "solve" : "done");
  useEffect(() => {
    if (phase !== "solve" || !ready) return;
    // Two frames: the endgame paints once under the solve before the fade starts.
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setPhase("fading"));
    });
    return () => cancelAnimationFrame(id);
  }, [phase, ready]);
  useEffect(() => {
    if (phase !== "fading") return;
    const t = window.setTimeout(() => setPhase("done"), HANDOVER_MS + 40);
    return () => window.clearTimeout(t);
  }, [phase]);
  return phase;
}

/** Today's completion bloom on the board (bloom.ts): drawn on a finish seen live, lifted at its
 * settle beat or the moment the person starts something on the board. */
function useBloom(
  solve: SolveHandover | undefined,
  engine: EndgamePlayer | null,
): { phase: BloomPhase; onSettled: (settled: boolean) => void } {
  const [phase, setPhase] = useState<BloomPhase>(() =>
    bloomStart(solve !== undefined, solve !== undefined),
  );
  const onSettled = useCallback(
    (settled: boolean) =>
      setPhase((p) => bloomStep(p, { kind: "beat", settled })),
    [],
  );
  useEffect(() => {
    if (!engine || phase !== "drawing") return;
    const check = () => {
      const s = engine.getSnapshot();
      // Off the finished board: playing, a word open, a moment stepped to.
      if (s.playing || s.storyKey !== null || s.pill !== null)
        setPhase((p) => bloomStep(p, { kind: "board" }));
    };
    check();
    return engine.subscribe(check);
  }, [engine, phase]);
  useEffect(() => {
    if (phase !== "lifting") return;
    const t = window.setTimeout(
      () => setPhase((p) => bloomStep(p, { kind: "lifted" })),
      LIFT_MS + 40,
    );
    return () => window.clearTimeout(t);
  }, [phase]);
  return { phase, onSettled };
}

/** Whether the replay has been entered: the log played, or stepped or scrubbed off the finished
 * board. A word's view is not the replay, and leaves the board where it stands. Once true it
 * stays, so the board takes its replay size once and keeps it (ENDGAME-SURFACE.md 2.8). */
function useReplayed(engine: EndgamePlayer | null): boolean {
  const [replayed, setReplayed] = useState(false);
  useEffect(() => {
    if (!engine || replayed) return;
    const check = () => {
      const s = engine.getSnapshot();
      if (s.storyKey === null && (s.playing || s.pill !== null))
        setReplayed(true);
    };
    check();
    return engine.subscribe(check);
  }, [engine, replayed]);
  return replayed;
}

const NO_LETTERS: ReadonlyMap<number, string> = new Map();
const NO_DOTS: ReadonlySet<number> = new Set();
const noColor = (): string => "transparent";

export function EndgameRoom({
  form,
  puzzle,
  letters,
  picks,
  solve,
  cursor,
  initialClue,
  overlay,
  waits = false,
  plain = false,
  quietFinish = false,
  finish = null,
  staged = false,
  marquee = null,
  next = null,
  personalities = null,
  lighting,
}: {
  form: EndgameForm;
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  /** The picks, in the list form; null in every other. */
  picks: readonly WirePick[] | null;
  solve: SolveHandover | undefined;
  cursor: number | null;
  initialClue: Clue | undefined;
  /** Over the whole room: the titles reveal, while it plays (titles/TitlesReveal.tsx). */
  overlay?: ReactNode;
  /** The finish waits for what the puzzle ends with. */
  waits?: boolean;
  /** The page shows no one's colour: a quiet phone while the TV says the names
   * (titles/scene.ts `plainBoard`, ENDGAME.md rulings 50 and 52). The board's colour layers stand
   * down, and the log under it draws everyone in the neutral (people.ts `plainPeople`). */
  plain?: boolean;
  /** A live finish with a TV in the room: the bloom plays in no one's colour (ruling 52). */
  quietFinish?: boolean;
  /** In a room with titles, the finish's clay in the bloom's place (titles/KilnFinish.tsx). */
  finish?: ((onSettled: (settled: boolean) => void) => ReactNode) | null;
  /** The titles are up on a stage, here or on the TV, so nobody sees what moves in this room. */
  staged?: boolean;
  /** The titles' credits row (titles/Marquee.tsx). It never takes room above the board, which
   * keeps the solve's frame: on a desktop it stands in the tray's row under the board, on a phone
   * at the top of the column under it, where the moments' strip stands in play. */
  marquee?: ReactNode;
  /** What comes after this puzzle: the last thing on the log's page. */
  next?: ReactNode;
  /** What everyone was like, once the ceremony is over (endgame/personalities). */
  personalities?: PersonalitiesView | null;
  /** One person's squares lit on the finished board. */
  lighting?: Lighting | undefined;
}) {
  const engine = useMaybeEngine();
  const bits = useRoomBits();
  const { options } = bits;
  const shown = useMemo(
    () => (plain ? { ...bits, people: plainPeople(bits.people) } : bits),
    [plain, bits],
  );
  const desktop = useDesktop();
  const shape = useMemo(() => shapeOf(puzzle), [puzzle]);
  const handover = useHandover(
    solve !== undefined,
    form !== "loading" && !waits,
  );
  const showSolve = solve !== undefined && handover !== "done";
  // Opened finished, with the answers on their way: the board waits for its letters and their colours,
  // which come together, and nothing round it says anything until they do.
  const waiting = form === "loading" && solve === undefined;
  const bloom = useBloom(solve, engine);
  // On a phone the whole grid fits once the replay is entered, so a moment's squares are never
  // off screen; at rest on the finished board it keeps the solve's frame.
  const replayed = useReplayed(engine);
  // The bloom starts as the solve starts to lift, so the colour draws in as the column does: one
  // moment, whatever the endgame's data took to arrive.
  const showBloom =
    solve !== undefined && handover !== "solve" && bloom.phase !== "gone";
  const onStart = solve?.onStart;
  useEffect(() => {
    if (showBloom) onStart?.();
  }, [showBloom, onStart]);
  // Nothing of what everyone was like until the finish has done drawing, titles or none.
  const said = showSolve || showBloom ? null : personalities;
  // Decided as the bloom starts to draw, then held: it never changes colour while it plays.
  const [heldPlain, setHeldPlain] = useState<boolean | null>(null);
  const bloomIsPlain = bloomPlain(heldPlain, showBloom, quietFinish);
  if (bloomIsPlain !== heldPlain) setHeldPlain(bloomIsPlain);
  // The list form's chosen moment, shared by its column and its board; -1 is the finished board.
  const [chosen, setChosen] = useState(-1);
  // The keys' room is kept under the board until nobody sees it go, and then it is gone for good.
  const [keysRoom, setKeysRoom] = useState(solve?.keysStood === true);
  if (keysRoom && (staged || replayed || chosen !== -1)) setKeysRoom(false);
  const [cluesOpen, setCluesOpen] = useState(false);
  const openClues = useCallback(() => setCluesOpen((o) => !o), []);
  const closeClues = useCallback(() => setCluesOpen(false), []);
  const ending = useEnding();
  useEffect(() => {
    if (ending.again) setChosen(-1);
  }, [ending.again]);

  return (
    <Shown bits={shown} said={said} lighting={lighting}>
      <SolveFrame
        shape={shape}
        keys={keysRoom ? "gone" : undefined}
        className="er-room"
        data-testid="endgame"
        data-form={form}
        data-handover={handover}
        data-bloom={bloom.phase}
        data-replayed={replayed ? "" : undefined}
        data-plain={plain ? "" : undefined}
        data-waiting={waiting ? "" : undefined}
        data-ending={
          ending.shows === "playing"
            ? ending.strip?.passes || ending.staged !== null
              ? "past"
              : ""
            : undefined
        }
        aria-busy={waiting}
        style={
          {
            "--er-handover": `${HANDOVER_MS}ms`,
            "--er-lift": `${LIFT_MS}ms`,
          } as CSSProperties
        }
      >
        {engine ? (
          <EngineBand engine={engine} onList={openClues} />
        ) : (
          <Band clue={initialClue} />
        )}
        <div className="solve-flow er-grid flex-1 min-h-0">
          <div
            data-place="stage"
            className="board-stage h-full min-h-0 overflow-auto p-3 flex flex-col er-stage"
            style={
              {
                "--board-cols": puzzle.cols,
                "--board-aspect": `${puzzle.cols} / ${puzzle.rows}`,
              } as CSSProperties
            }
          >
            <div
              data-place="board"
              className="board-fit board-scroll er-fit"
              style={{ aspectRatio: `${puzzle.cols} / ${puzzle.rows}` }}
            >
              {engine ? (
                <EndgameBoard
                  cursor={cursor}
                  letters={letters}
                  covered={showBloom}
                />
              ) : form === "list" && picks !== null ? (
                <div className="relative">
                  <ListBoard
                    puzzle={puzzle}
                    letters={letters}
                    picks={picks}
                    chosen={chosen}
                  />
                  {chosen === -1 && <ListGlaze puzzle={puzzle} />}
                  <PlainEnding
                    puzzle={puzzle}
                    letters={letters}
                    aside={chosen !== -1 || showBloom}
                  />
                </div>
              ) : (
                <RestBoard
                  puzzle={puzzle}
                  letters={waiting ? NO_LETTERS : letters}
                  waiting={waiting || showBloom}
                />
              )}
              {showBloom && (
                // Today's drawing, in the board's place: the room's own CompletedMosaic, unchanged.
                <div
                  className="er-bloom"
                  data-lifting={bloom.phase === "lifting" ? "" : undefined}
                  aria-hidden
                >
                  {finish !== null ? (
                    finish(bloom.onSettled)
                  ) : (
                    <div className="board-wrap relative">
                      {solve.bloom(bloom.onSettled, bloomIsPlain === true)}
                    </div>
                  )}
                </div>
              )}
              {solve !== undefined && (
                <EndingLayer puzzle={puzzle} letters={letters} />
              )}
              {showSolve && (
                <div className="er-handover er-handover-grid" aria-hidden>
                  <div className="board-wrap relative">
                    {solve.grid}
                    <EndingPlay puzzle={puzzle} letters={letters} />
                  </div>
                </div>
              )}
            </div>
            {/* The tray's row. On desktop it stays, empty, so the board stays centred where it was;
              on a phone the tray only fades where it stood, over the column. */}
            {desktop && marquee !== null ? (
              <div data-place="tray" className="er-under">
                <div
                  className={`${TRAY_ROW} er-trayslot`}
                  data-gone={showSolve ? undefined : ""}
                  aria-hidden
                  inert
                >
                  <ReactionTray options={options} onReact={() => {}} />
                </div>
                {!showSolve && <div className="er-marquee">{marquee}</div>}
              </div>
            ) : (
              <div
                data-place="tray"
                className={`${TRAY_ROW} er-trayslot`}
                data-gone={showSolve ? undefined : ""}
                aria-hidden
                inert
              >
                <ReactionTray options={options} onReact={() => {}} />
              </div>
            )}
          </div>
          <EndgameColumn
            form={form}
            desktop={desktop}
            picks={picks}
            chosen={chosen}
            onChoose={setChosen}
            fading={handover === "fading"}
            cluesOpen={cluesOpen}
            onClues={openClues}
            onCloseClues={closeClues}
            head={desktop || showSolve ? null : marquee}
            next={showSolve || showBloom ? null : next}
          />
        </div>
        <Side>
          {engine ? (
            <EndgameSide />
          ) : form !== "loading" ? (
            <PlainSide puzzle={puzzle} />
          ) : null}
        </Side>
        {showSolve && (
          <div className="er-handover" aria-hidden inert>
            {solve.clues}
          </div>
        )}
        {showSolve && solve.keyboard !== null && (
          <div className="er-handover er-handover-keys" aria-hidden>
            {solve.keyboard}
          </div>
        )}
        {engine && <Keys engine={engine} />}
        {overlay}
      </SolveFrame>
    </Shown>
  );
}

/** What the room's parts read: the people as drawn now, and what each was like. */
function Shown({
  bits,
  said,
  lighting,
  children,
}: {
  bits: RoomBits;
  said: PersonalitiesView | null;
  lighting: Lighting | undefined;
  children: ReactNode;
}) {
  // The reader's own squares are lit once there are words to say whose they are, and not over a page kept
  // quiet for a TV. A chair somebody pressed is lit whatever is said.
  const quiet = usePageQuiet();
  const mute = said === null || quiet;
  const light = useMemo<Lighting>(() => {
    if (lighting === undefined) return NO_LIGHT;
    return mute && lighting.chair === null
      ? { ...lighting, light: null }
      : lighting;
  }, [lighting, mute]);
  return (
    <RoomContext.Provider value={bits}>
      <LightContext.Provider value={light}>
        <PersonalitiesContext.Provider value={said}>
          {children}
        </PersonalitiesContext.Provider>
      </LightContext.Provider>
    </RoomContext.Provider>
  );
}

/** The finished board with nothing known of how it was solved: the letters, and one person's squares
 * while their place round the board is pressed. */
function RestBoard({
  puzzle,
  letters,
  waiting,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  /** The letters are on their way, or the finish draws over them: no time for the ending again. */
  waiting: boolean;
}) {
  const board = useRef<StageBoardApi>(null);
  const { light } = useLight();
  useLayoutEffect(() => {
    board.current?.light(light?.cells ?? null, light?.color);
  }, [light, puzzle, letters]);
  return (
    <div className="board-wrap relative">
      <StageBoard
        ref={board}
        puzzle={puzzle}
        log={null}
        letters={letters}
        colorOf={noColor}
        dots={NO_DOTS}
        interactive={false}
        label={Copy.solve.grid.name({ cols: puzzle.cols, rows: puzzle.rows })}
      />
      <ListGlaze puzzle={puzzle} />
      <PlainEnding puzzle={puzzle} letters={letters} aside={waiting} />
    </div>
  );
}

/** The ending asked for again, over the finished board of a person without the keystrokes. */
function PlainEnding({
  puzzle,
  letters,
  aside,
}: {
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  aside: boolean;
}) {
  const { light, release } = useLight();
  const { again } = useEnding();
  useEffect(() => {
    if (again) release();
  }, [again, release]);
  return (
    <EndingRest
      puzzle={puzzle}
      letters={letters}
      aside={aside || light !== null}
    />
  );
}

/** The finished board of a person without the keystrokes, at rest: glazed, but for the squares that
 * step back while one person's are lit. */
function ListGlaze({ puzzle }: { puzzle: Puzzle }) {
  const glaze = useRestGlaze();
  const { light } = useLight();
  return useEndingUp(light !== null) ? null : (
    <GlazedRest puzzle={puzzle} glaze={glaze} light={light} />
  );
}

/** The board's other side, where the frame has one and the person has not put the clues out of
 * sight. */
function Side({ children }: { children: ReactNode }) {
  const frame = useFrameState();
  return frame !== null && frame.solved.spare !== null && !frame.hidden
    ? children
    : null;
}

function Keys({ engine }: { engine: EndgamePlayer }) {
  const { reactions } = useRoomBits();
  useEndgameKeys(engine, reactions);
  return null;
}

/** The band before there is a play: the clue the solve ended on, as it stood. */
function Band({
  clue,
  onOpen,
  onPrev = () => {},
  onNext = () => {},
}: {
  clue: Clue | undefined;
  onOpen?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <div data-place="band">
      <ClueStrip clue={clue} onOpen={onOpen} />
      <ClueBar
        clue={clue}
        completed
        onOpen={onOpen ?? (() => {})}
        onPrev={onPrev}
        onNext={onNext}
      />
      <SkipEnding />
    </div>
  );
}

/** The band names the word the board lights: what a click would open, the open word, the
 * line's word, else the last it named. On a phone its arrows page through the words and its
 * label opens the clue list. */
function EngineBand({
  engine,
  onList,
}: {
  engine: EndgamePlayer;
  onList: () => void;
}) {
  const snap = useSnap();
  void snap.band;
  const word = engine.bandWord() as Clue | null;
  const page = (delta: number) => {
    if (engine.story) return engine.moveWord(delta);
    const from = word ?? engine.pager[0];
    const next = from ? pageFrom(engine.pager, from, delta) : null;
    if (next) engine.openWord(next);
  };
  return (
    <Band
      clue={word ?? undefined}
      onOpen={onList}
      onPrev={() => page(-1)}
      onNext={() => page(1)}
    />
  );
}
