// A word a member shows on the party TV, Lifted (brand log 2026-12-15): the word rises out of the
// board in place while the board dims, its tries replay large in its own squares (a wrong letter
// ringed in its typist's colour, an erasure struck), then the finished word holds. Close sets it
// back down into the board. Drawn over the screening's board, in the board's own TV units.
//
// The TV paces the word itself (wordScreening.ts): every frame is a function of the time since
// this show arrived, so the same word shown again plays again from its tries. Under Reduce Motion
// nothing travels: the word is up at once and goes at once, its tries still replay, and no letter
// lands with a fade.
//
// A TV with no screening (no play log for its seat, or a room on rows this build tells
// differently) has no tries to play: the word rises out of the finished board holding its
// finished answer, each square in its writer's wash, and a show of the same word again leaves it
// standing.
import type { Hands } from "../../grid/hands";
import { HandLetter } from "../../grid/parts/HandLetter";
import { SquareValue } from "../../grid/parts/SquareValue";
import { PLACE } from "../../grid/corners";
import { UNIT } from "../../grid/units";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { Clue, Puzzle } from "../../domain/types";
import { SETTLED_WASH_ALPHA, WASH_ALPHA } from "../../endgame/bloomDrawing";
import type { ShownWord } from "../follower/follower";
import type { ScreenPlayer } from "../follower/screen";
import { momentAt } from "../follower/wordPage";
import type { StoryParts, WordMoment } from "../follower/wordPage";
import {
  SCREENING,
  easeOut,
  facesAt,
  screenWord,
  standingFaces,
} from "../follower/wordScreening";
import type { Face, Frame, Screening } from "../follower/wordScreening";
import { flight, lifted, onBoard, placeOf, squares } from "./lifted";
import type { Box, Rect } from "./lifted";

/** One show of a word: its clue, when it arrived and whether it was up. */
interface Take {
  readonly take: number;
  readonly clue: Clue;
  readonly at: number;
  /** The same word as the show before, still up: its tries replay without rising again. */
  readonly again: boolean;
}

/** How dark the board goes under a lifted word. */
export const VEIL = 0.8;

/** The finished board, for a TV with no tries to play: each square's letter and its writer. */
export interface FinishedWord {
  readonly letters: ReadonlyMap<number, string>;
  readonly writers: ReadonlyMap<number, string>;
  /** The ones written by hand, which rise as they were written. */
  readonly hands?: Hands;
}

/** The word with no tries: it rises (at once under Reduce Motion, and not again for the same
 * word), then holds. */
function stillFrame(
  ms: number,
  o: { reduced: boolean; again: boolean },
): Frame {
  if (o.reduced || o.again || ms >= SCREENING.openMs)
    return { phase: "held", open: 1, clear: 1, step: 0 };
  return {
    phase: "opening",
    open: easeOut(ms / SCREENING.openMs),
    clear: 0,
    step: 0,
  };
}

/** The finished answer in the word's squares, every one right, in its writer's wash. */
function finishedFaces(
  f: FinishedWord,
  cells: readonly number[],
): LiftedFace[] {
  return cells.map((cell): LiftedFace => {
    const letter = f.letters.get(cell);
    if (letter === undefined) return { k: "empty" };
    const hand = f.hands?.get(cell)?.path;
    return {
      k: "letter",
      letter,
      correct: true,
      by: f.writers.get(cell) ?? "",
      fresh: false,
      ...(hand === undefined ? {} : { hand }),
    };
  });
}

/** A square's face, with the letter as it was written where that is known. Only the finished answer's is: the tries
 * are in print. */
type LiftedFace = Face & { readonly hand?: string };

/** A shown word at this frame: everything the lifted squares, and the TV's page beside them, draw
 * from. One clock moves them all. */
export interface WordShow {
  readonly clue: Clue;
  /** The word's story, the phone's own (ScreenPlayer.storyOf); null with no player. */
  readonly parts: StoryParts | null;
  readonly screening: Screening | null;
  /** Where the screening stands in the story; null with no story, and while it goes back down. */
  readonly moment: WordMoment | null;
  readonly phase: Frame["phase"] | "closing";
  /** 0 on the board, 1 up. */
  readonly open: number;
  readonly faces: readonly LiftedFace[];
  /** How much of the letters show: the lead fades the paused board's letters out. */
  readonly ink: number;
  /** The step the faces are at: a fresh square lands once per step. */
  readonly step: number;
  /** The word is whole and held: its washes settle to the endgame's settled weight. */
  readonly settled: boolean;
}

/**
 * Keep time for the word a member shows: it opens on a new show (or plays again), and goes back
 * down when the show ends. Every frame while it rises, replays or goes; still once it holds.
 */
export function useWordShow({
  shown,
  puzzle,
  player,
  finished,
  reduced,
}: {
  shown: ShownWord | null;
  puzzle: Puzzle;
  /** The screening's player, for the word's tries; null on a TV with no screening. */
  player: ScreenPlayer | null;
  /** The finished board, drawn in the word when there is no player. */
  finished?: FinishedWord | undefined;
  reduced: boolean;
}): WordShow | null {
  const [up, setUp] = useState<Take | null>(null);
  const [leaving, setLeaving] = useState<{ take: Take; at: number } | null>(
    null,
  );
  const upRef = useRef<Take | null>(null);
  upRef.current = up;

  // A new show opens its word (or plays it again); none sets the word back down. Before paint, so
  // the frame a show lands on already draws the word, never a frame of what stood before it.
  const key =
    shown === null
      ? null
      : `${shown.take}:${shown.word.dir}:${String(shown.word.num)}`;
  useLayoutEffect(() => {
    const was = upRef.current;
    const clues =
      shown?.word.dir === "across" ? puzzle.acrossClues : puzzle.downClues;
    const clue =
      shown === null
        ? undefined
        : clues.find((c) => c.number === shown.word.num);
    if (shown === null || clue === undefined) {
      setUp(null);
      setLeaving(was === null || reduced ? null : { take: was, at: now() });
      return;
    }
    setLeaving(null);
    setUp({
      take: shown.take,
      clue,
      at: now(),
      again:
        was !== null &&
        was.clue.cells.length === clue.cells.length &&
        was.clue.cells.every((c, i) => c === clue.cells[i]),
    });
    // The key names the show; puzzle and reduced never change under one.
  }, [key]);

  const word = up ?? leaving?.take ?? null;
  const clue = word?.clue ?? null;
  const parts = useMemo(
    () => (clue === null || player === null ? null : player.storyOf(clue)),
    [player, clue],
  );
  const screening = useMemo(
    () => (parts === null ? null : screenWord(parts)),
    [parts],
  );

  const frameOf = (take: Take, at: number): Frame =>
    screening === null
      ? stillFrame(at - take.at, { reduced, again: take.again })
      : momentAt(parts as StoryParts, screening, at - take.at, {
          reduced,
          again: take.again,
        }).frame;

  const [t, setT] = useState(now);
  const held = up !== null && frameOf(up, t).phase === "held";
  const ticking = (up !== null && !held) || leaving !== null;
  useEffect(() => {
    if (!ticking) return;
    let raf = 0;
    const tick = (): void => {
      const n = now();
      setT(n);
      setLeaving((l) =>
        l !== null && n - l.at >= SCREENING.closeMs ? null : l,
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ticking]);

  if (word === null) return null;
  const moment =
    up === null || parts === null || screening === null
      ? null
      : momentAt(parts, screening, t - up.at, { reduced, again: up.again });
  const frame = up === null ? null : (moment?.frame ?? frameOf(up, t));
  const open =
    leaving !== null
      ? 1 - easeOut((t - leaving.at) / SCREENING.closeMs)
      : (frame?.open ?? 0);
  // What the board stands at under the word: before its tries clear it, and as it goes back.
  const cells = word.clue.cells;
  const standing = (): LiftedFace[] =>
    player === null
      ? finishedFaces(finished ?? NOTHING, cells)
      : standingFaces(player.board, cells, player.pos());
  const { faces, ink } =
    screening === null || frame === null
      ? { faces: standing(), ink: 1 }
      : frame.phase === "opening" || frame.phase === "lead"
        ? {
            faces: up?.again
              ? facesAt(screening, screening.keys.length)
              : standing(),
            ink: 1 - frame.clear,
          }
        : { faces: facesAt(screening, frame.step), ink: 1 };
  return {
    clue: word.clue,
    parts,
    screening,
    moment,
    phase: leaving !== null ? "closing" : (frame?.phase ?? "closing"),
    open,
    faces,
    ink,
    step: frame?.step ?? 0,
    settled: frame?.phase === "held" && leaving === null,
  };
}

export function LiftedWord({
  shown,
  puzzle,
  player,
  finished,
  box,
  colorOf,
  reduced,
}: {
  shown: ShownWord | null;
  puzzle: Puzzle;
  /** The screening's player, for the word's tries; null on a TV with no screening. */
  player: ScreenPlayer | null;
  /** The finished board, drawn in the word when there is no player. */
  finished?: FinishedWord;
  box: Box;
  colorOf: (userId: string | null) => string;
  reduced: boolean;
}) {
  const show = useWordShow({ shown, puzzle, player, finished, reduced });
  if (show === null) return null;
  return (
    <Lifted
      show={show}
      puzzle={puzzle}
      box={box}
      colorOf={colorOf}
      reduced={reduced}
    />
  );
}

/** A shown word drawn over the board it rose from: the veil, the socket and the word's squares. */
export function Lifted({
  show,
  puzzle,
  box,
  colorOf,
  reduced,
}: {
  show: WordShow;
  puzzle: Puzzle;
  box: Box;
  colorOf: (userId: string | null) => string;
  reduced: boolean;
}) {
  const cells = show.clue.cells;
  const place = placeOf(cells, puzzle.cols);
  const from = onBoard(place, puzzle.cols, puzzle.rows, box);
  const to = lifted(place, puzzle.cols, puzzle.rows, box);
  const rects = cells.map((_, i) => flight(from, to, i, 1, show.open));
  return (
    <div
      className="tv-lifted"
      aria-hidden
      data-reduced={reduced || undefined}
      data-phase={show.phase}
      style={{ "--lift": show.open } as CSSProperties}
    >
      <div className="tv-lifted-veil" style={{ opacity: VEIL * show.open }} />
      {/* The socket the word rose out of: its squares, empty and in shadow. */}
      <div className="tv-lifted-socket" style={{ opacity: show.open }}>
        {squares(from, place.len).map((r, i) => (
          <i key={i} style={at(r)} />
        ))}
      </div>
      <WordSquares
        rects={rects}
        faces={show.faces}
        ink={show.ink}
        step={show.step}
        settled={show.settled}
        number={show.clue.number}
        colorOf={colorOf}
        reduced={reduced}
      />
    </div>
  );
}

const now = (): number => performance.now();

const NOTHING: FinishedWord = { letters: new Map(), writers: new Map() };

const at = (r: Rect): CSSProperties => ({
  left: `calc(var(--u) * ${r.x})`,
  top: `calc(var(--u) * ${r.y})`,
  width: `calc(var(--u) * ${r.size})`,
  height: `calc(var(--u) * ${r.size})`,
});

/**
 * The word's squares off the board: each the stage board's own square (its hairline, the owner's
 * wash under a right letter, the typist's ring round a wrong one, the clue number), and an erasure
 * as the word detail draws it, the struck letter in the eraser's colour.
 */
function WordSquares({
  rects,
  faces,
  ink,
  step,
  settled,
  number,
  colorOf,
  reduced,
}: {
  rects: readonly Rect[];
  faces: readonly LiftedFace[];
  /** How much of the letters show: the lead fades the paused board's letters out. */
  ink: number;
  /** The step the faces are at: a fresh square lands once per step. */
  step: number;
  /** The word is whole and held: its washes settle to the endgame's settled weight. */
  settled: boolean;
  number: number;
  colorOf: (userId: string | null) => string;
  reduced: boolean;
}) {
  return (
    <div className="tv-lifted-word">
      {rects.map((r, i) => {
        const f: LiftedFace = faces[i] ?? { k: "empty" };
        const fresh = f.k !== "empty" && f.fresh && !reduced;
        return (
          <svg
            key={i}
            className="tv-lifted-sq"
            viewBox={`0 0 ${UNIT} ${UNIT}`}
            style={at(r)}
          >
            <rect
              width={UNIT}
              height={UNIT}
              fill="var(--cell-default)"
              stroke="var(--stroke)"
              strokeWidth={0.6}
            />
            {f.k === "letter" && f.correct && (
              <rect
                x={0.3}
                y={0.3}
                width={UNIT - 0.6}
                height={UNIT - 0.6}
                className="tv-lifted-wash"
                fill={colorOf(f.by)}
                style={{
                  opacity: settled ? SETTLED_WASH_ALPHA : WASH_ALPHA * ink,
                }}
              />
            )}
            {f.k === "letter" && !f.correct && (
              <rect
                x={2.6}
                y={2.6}
                width={UNIT - 5.2}
                height={UNIT - 5.2}
                rx={2}
                fill="none"
                stroke={colorOf(f.by)}
                strokeWidth={2.4}
                opacity={ink}
              />
            )}
            {i === 0 && (
              <text
                x={PLACE.number.x}
                y={PLACE.number.y}
                fontSize={PLACE.number.size}
                fontWeight={PLACE.number.weight}
                fill="var(--clue-number)"
              >
                {number}
              </text>
            )}
            {f.k === "letter" && f.hand !== undefined && (
              <HandLetter
                path={f.hand}
                value={f.letter}
                fill="var(--letter)"
                opacity={ink}
              />
            )}
            {f.k !== "empty" && f.hand === undefined && (
              <SquareValue
                key={fresh ? `${step}` : "still"}
                value={f.letter}
                className={fresh ? "tv-lifted-land" : undefined}
                fill="var(--letter)"
                opacity={(f.k === "erased" ? 0.5 : 1) * ink}
              />
            )}
            {f.k === "erased" && (
              <line
                x1={10}
                y1={27}
                x2={26}
                y2={9}
                stroke={colorOf(f.by)}
                strokeWidth={2}
                strokeLinecap="round"
                opacity={ink}
              />
            )}
            {fresh && f.k === "erased" && (
              <rect
                key={`flash-${step}`}
                className="tv-lifted-flash"
                width={UNIT}
                height={UNIT}
                fill={colorOf(f.by)}
              />
            )}
          </svg>
        );
      })}
    </div>
  );
}
