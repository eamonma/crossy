// The finished room in the solving room's own frame. Every class on the band, the grid, the stage,
// the fit box and the tray's row is LiveApp's solving markup, verbatim, so the board's frame is
// the solve's by construction (ENDGAME-WEB-ROOM-PROTO.md, "No jump at completion"):
//
//   the band     the clue strip (the clue bar on a phone), naming the word the board lights
//   the stage    the board where it stood while solving; under it the tray's row, which holds its
//                height on desktop once the tray has gone, so the centred board never shifts
//   the column   the clue rail's cell, behind the same dashed rule: Paper or Story, one frame
//
// On a phone the column takes the space under the board, where the tray and the keyboard were.
//
// The clue list, as on iOS: the bar's clue circle (and on a phone the clue bar) opens the solve's
// clue sheet, every clue at full strength and the open word marked; a chosen clue opens that
// word's Story (clueSheet.ts). On a desk the sheet stands in the column's frame, so the board
// stays whole.
//
// The handover, on a finish seen live: the solve as it stood (its grid, its rail, the tray and,
// on a phone, the keyboard) stays on top, unchanged, until the endgame is drawn under it, then
// fades out over HANDOVER_MS while the column fades in. Opacity only, so Reduce Motion keeps it,
// shorter; nothing slides or scales. Today's completion drawing starts as the solve lifts and
// lifts off the endgame's board at its settle beat (bloom.ts). A room opened finished has neither.
import type { CSSProperties, RefObject } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Copy } from "@crossy/copy/web";
import type { Clue, Puzzle } from "../domain/types";
import { ReactionTray, TRAY_ROW } from "../reactions/ReactionTray";
import { ClueBar, ClueSheet, ClueStrip } from "../ui/Clues";
import { heldFrame, sheetFrame, sheetMarks } from "./clueSheet";
import type { SheetFrame } from "./clueSheet";
import { LIFT_MS, bloomStart, bloomStep } from "./bloom";
import type { BloomPhase } from "./bloom";
import { EndgameBoard } from "./EndgameBoard";
import { EndgameColumn } from "./EndgameColumn";
import { ListBoard } from "./EndgameList";
import { pageFrom } from "./pager";
import type { EndgamePlayer } from "./player";
import { useMaybeEngine, useSnap } from "./playerContext";
import { useRoomBits } from "./roomBits";
import type { SolveHandover } from "./roomBits";
import { StageBoard } from "./StageBoard";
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
}: {
  form: EndgameForm;
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  /** The picks, in the list form; null in every other. */
  picks: readonly WirePick[] | null;
  solve: SolveHandover | undefined;
  cursor: number | null;
  initialClue: Clue | undefined;
}) {
  const engine = useMaybeEngine();
  const { options } = useRoomBits();
  const desktop = useDesktop();
  const handover = useHandover(solve !== undefined, form !== "loading");
  const showSolve = solve !== undefined && handover !== "done";
  const bloom = useBloom(solve, engine);
  // The bloom starts as the solve starts to lift, so the colour draws in as the column does: one
  // moment, whatever the endgame's data took to arrive.
  const showBloom =
    solve !== undefined && handover !== "solve" && bloom.phase !== "gone";
  // The list form's chosen moment, shared by its column and its board; -1 is the finished board.
  const [chosen, setChosen] = useState(-1);
  const room = useRef<HTMLDivElement>(null);
  const [cluesOpen, setCluesOpen] = useState(false);
  const openClues = useCallback(() => setCluesOpen(true), []);
  const closeClues = useCallback(() => setCluesOpen(false), []);

  return (
    <div
      ref={room}
      className="er-room"
      data-testid="endgame"
      data-form={form}
      data-handover={handover}
      data-bloom={bloom.phase}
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
      {/* LiveApp's solving grid, verbatim, the `ultra` rows and the board's raised cap there
          included: from 2200px the solve docks its clues under the board, so the column takes
          the dock's row, at the dock's height, and the board keeps the solve's rect. */}
      <div className="flex-1 min-h-0 md:grid md:grid-cols-[minmax(0,4fr)_minmax(0,3fr)] wide:grid-cols-[minmax(0,1fr)_45rem] ultra:grid-cols-1 ultra:grid-rows-[minmax(0,1fr)_auto] er-grid">
        <div
          className="board-stage h-full min-h-0 overflow-auto md:overflow-hidden p-3 md:p-6 ultra:[--cell-cap:5.5rem] flex flex-col md:justify-center er-stage"
          style={
            {
              "--board-cols": puzzle.cols,
              "--board-aspect": `${puzzle.cols} / ${puzzle.rows}`,
            } as CSSProperties
          }
        >
          <div
            className="board-fit board-scroll er-fit"
            style={{ aspectRatio: `${puzzle.cols} / ${puzzle.rows}` }}
          >
            {engine ? (
              <EndgameBoard cursor={cursor} />
            ) : form === "list" && picks !== null ? (
              <ListBoard
                puzzle={puzzle}
                letters={letters}
                picks={picks}
                chosen={chosen}
              />
            ) : (
              <div className="board-wrap relative">
                <StageBoard
                  puzzle={puzzle}
                  log={null}
                  letters={letters}
                  colorOf={noColor}
                  dots={NO_DOTS}
                  interactive={false}
                  label={Copy.solve.grid.name({
                    cols: puzzle.cols,
                    rows: puzzle.rows,
                  })}
                />
              </div>
            )}
            {showBloom && (
              // Today's drawing, in the board's place: the room's own CompletedMosaic, unchanged.
              <div
                className="er-bloom"
                data-lifting={bloom.phase === "lifting" ? "" : undefined}
                aria-hidden
              >
                <div className="board-wrap relative">
                  {solve.bloom(bloom.onSettled)}
                </div>
              </div>
            )}
            {showSolve && (
              <div className="er-handover er-handover-grid" aria-hidden>
                <div className="board-wrap relative">{solve.grid}</div>
              </div>
            )}
          </div>
          {/* The tray's row. On desktop it stays, empty, so the board stays centred where it was;
              on a phone the tray only fades where it stood, over the column. */}
          <div
            className={`${TRAY_ROW} er-trayslot`}
            data-gone={showSolve ? undefined : ""}
            aria-hidden
            inert
          >
            <ReactionTray options={options} onReact={() => {}} />
          </div>
        </div>
        {/* The dock's row: below `ultra` it is no box at all (display: contents) and the column
            is the grid's second cell; from `ultra` it is the solve's ClueDock frame (its class,
            height and dashed rule), and the column stands in it at the rail's width, centred
            under the board. During the handover the solve's dock lies over it, as the rail
            does over the column below `ultra`. */}
        <div className="clue-dock er-dock contents ultra:flex min-h-0 border-t border-dashed border-border-dashed">
          <EndgameColumn
            form={form}
            desktop={desktop}
            picks={picks}
            chosen={chosen}
            onChoose={setChosen}
            handover={showSolve ? solve.rail : null}
            fading={handover === "fading"}
            onClues={openClues}
          />
          {showSolve && (
            <div className="er-handover er-handover-dock" aria-hidden>
              {solve.dock}
            </div>
          )}
        </div>
      </div>
      {showSolve && solve.keyboard !== null && (
        <div className="er-handover er-handover-keys" aria-hidden>
          {solve.keyboard}
        </div>
      )}
      {engine && <Keys engine={engine} />}
      {engine && (
        <Clues
          engine={engine}
          puzzle={puzzle}
          open={cluesOpen}
          onClose={closeClues}
          desktop={desktop}
          room={room}
        />
      )}
    </div>
  );
}

/** The column's box in the viewport while the sheet is open, kept as the window changes and
 * held through the close, so the sheet leaves inside the column (clueSheet.ts `heldFrame`). */
function useColumnFrame(
  open: boolean,
  room: RefObject<HTMLDivElement | null>,
): SheetFrame | null {
  const [frame, dispatch] = useReducer(heldFrame, null);
  // Measured before the first paint, so the sheet never shows a frame in its phone form.
  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const r = room.current
        ?.querySelector(".er-column")
        ?.getBoundingClientRect();
      dispatch({
        kind: "measure",
        box:
          r && r.width > 0
            ? { left: r.left, top: r.top, width: r.width, height: r.height }
            : null,
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      dispatch({ kind: "close" });
    };
  }, [open, room]);
  return frame;
}

/** The solve's clue sheet, clues only: no tabs, no presence, nothing dimmed. */
function Clues({
  engine,
  puzzle,
  open,
  onClose,
  desktop,
  room,
}: {
  engine: EndgamePlayer;
  puzzle: Puzzle;
  open: boolean;
  onClose: () => void;
  desktop: boolean;
  room: RefObject<HTMLDivElement | null>;
}) {
  const snap = useSnap();
  const word =
    snap.storyKey !== null ? (engine.story?.parts.word ?? null) : null;
  const marks = sheetMarks(word);
  const column = useColumnFrame(open, room);
  return (
    <ClueSheet
      open={open}
      onClose={onClose}
      across={puzzle.acrossClues}
      down={puzzle.downClues}
      activeAcross={marks.activeAcross}
      activeDown={marks.activeDown}
      currentDirection={marks.currentDirection}
      frame={sheetFrame(desktop, column)}
      returnFocus
      onJump={(clue) => engine.openClue(clue)}
    />
  );
}

function Keys({ engine }: { engine: EndgamePlayer }) {
  const { reactions } = useRoomBits();
  useEndgameKeys(engine, reactions);
  return null;
}

/** The band before there is a play: the clue the solve ended on, as it stood. */
function Band({
  clue,
  onOpen = () => {},
  onPrev = () => {},
  onNext = () => {},
}: {
  clue: Clue | undefined;
  onOpen?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <>
      <ClueStrip clue={clue} oneLine />
      <ClueBar
        clue={clue}
        completed
        onOpen={onOpen}
        onPrev={onPrev}
        onNext={onNext}
      />
    </>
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
