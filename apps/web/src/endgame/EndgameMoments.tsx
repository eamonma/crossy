// The picks as a plain list (design/post-game/ENDGAME-SURFACE.md section 3): each pick a time
// and its sentence, in order, ending with the finished board. It is the form without motion,
// and it serves three cases.
//
//   Reduce Motion          the list takes the bay in place of the log, with the next and
//                          previous steps in place of play. Choosing a pick sets the board to
//                          its moment with a short cross-fade and lights its squares. A word
//                          opens from the board, and its detail does not sweep.
//   no keystrokes          a person who joined after the game completed. The list, on the
//                          finished board. Choosing a pick lights its squares; the board does
//                          not change, and there is no word detail.
//   a screen reader        the same list, first in the bay, whatever else is drawn there
//                          (`MomentList` with `visuallyHidden`).
//
// Nothing here advances by itself and nothing travels.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TrackNextIcon, TrackPreviousIcon } from "@radix-ui/react-icons";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../domain/types";
import { EndgameStage } from "./EndgameStage";
import { picksOfWord, wordKey, wordsInOrder } from "./logRows";
import type { GridWord, LogRow, RowWord } from "./logRows";
import { buildSchedule, litCells, stepRow } from "./pace";
import type { People } from "./people";
import { PickCaption } from "./PickCaption";
import type { PlayLog } from "./playLog";
import { clockDigits } from "./sentences";
import type { RenderedPick } from "./sentences";
import { StageBoard } from "./StageBoard";
import type { StageBoardApi } from "./StageBoard";
import { WordDetail } from "./WordDetail";

/** One item of the list: a pick, or the finished board when `pick` is null. */
export interface Moment {
  /** The item's place among the log's rows, or its index when there is no log. */
  readonly row: number;
  readonly seconds: number;
  readonly pick: RenderedPick | null;
}

/** The moments a log's rows hold: every pick, then the finished board. */
export function momentsOf(rows: readonly LogRow[]): Moment[] {
  return rows.flatMap((row, i): Moment[] =>
    row.kind === "word"
      ? []
      : [
          {
            row: i,
            seconds: row.t,
            pick: row.kind === "pick" ? row.pick : null,
          },
        ],
  );
}

/**
 * The list itself. Each item reads its time and its sentence, and activating one chooses it.
 * `visuallyHidden` keeps it for assistive technology alone, out of the tab order: a sighted
 * keyboard has the step buttons and the arrow keys for the same moves.
 */
export function MomentList({
  moments,
  current,
  people,
  onChoose,
  visuallyHidden = false,
}: {
  moments: readonly Moment[];
  /** The chosen item's `row`, or -1. */
  current: number;
  people: People;
  onChoose: (moment: Moment) => void;
  visuallyHidden?: boolean;
}) {
  return (
    <ol
      className={visuallyHidden ? "sr-only" : "eg-moments"}
      aria-label={Copy.endgame.moments.name}
    >
      {moments.map((moment) => (
        <li key={moment.row}>
          <button
            type="button"
            className="eg-moment"
            tabIndex={visuallyHidden ? -1 : undefined}
            aria-current={moment.row === current ? "true" : undefined}
            onClick={() => onChoose(moment)}
          >
            <span className="eg-row-time eg-digits">
              {clockDigits(moment.seconds)}
            </span>{" "}
            {moment.pick === null ? (
              <span className="eg-caps">{Copy.endgame.log.finished}</span>
            ) : (
              <PickCaption pick={moment.pick} people={people} as="span" />
            )}
          </button>
        </li>
      ))}
    </ol>
  );
}

/** What a step says aloud, politely: the pick's sentence, or the finished board. */
export const spokenMoment = (pick: RenderedPick | null): string =>
  pick === null ? Copy.endgame.log.finished : pick.text;

export function EndgameMoments({
  puzzle,
  log,
  rows,
  picks,
  words,
  letters,
  people,
}: {
  puzzle: Puzzle;
  /** The keystrokes, under Reduce Motion. Null for a person who does not have them. */
  log: PlayLog | null;
  /** The log's rows when there is a log; otherwise unused. */
  rows: readonly LogRow[];
  picks: readonly RenderedPick[];
  words: ReadonlyMap<string, GridWord>;
  /** The finished board's letters from the game view, for the board with no keystrokes. */
  letters: ReadonlyMap<number, string>;
  people: People;
}) {
  const playable = puzzle.cols * puzzle.rows - puzzle.blocks.size;
  // With a log, the moments are its pick rows and end row, and a moment's position is the one
  // the log gives that row, so the list and the log agree about every board. Without one,
  // they are the picks as sent and the finished board.
  const schedule = useMemo(
    () => (log === null ? null : buildSchedule(rows, log)),
    [rows, log],
  );
  const moments = useMemo<Moment[]>(
    () =>
      log !== null
        ? momentsOf(rows)
        : [
            ...picks.map((pick, i): Moment => ({
              row: i,
              seconds: pick.pick.atSeconds,
              pick,
            })),
            {
              row: picks.length,
              seconds: picks[picks.length - 1]?.pick.atSeconds ?? 0,
              pick: null,
            },
          ],
    [log, rows, picks],
  );
  const end = moments[moments.length - 1] as Moment;

  const [current, setCurrent] = useState(end.row);
  const [detail, setDetail] = useState<RowWord | null>(null);
  const detailRef = useRef<RowWord | null>(null);
  detailRef.current = detail;
  const board = useRef<StageBoardApi>(null);
  const live = useRef<HTMLDivElement>(null);
  const lastCell = useRef<number | null>(null);

  const colorOf = useCallback(
    (userId: string | null) => people.colorOf(userId),
    [people],
  );
  const dots = useMemo(
    () => new Set(picks.flatMap((p) => p.pick.cells)),
    [picks],
  );
  const position = useCallback(
    (moment: Moment): number =>
      log === null ? 0 : (schedule?.at[moment.row] ?? log.count),
    [log, schedule],
  );

  /** Draw the board for a moment: its position (when there is a log) and its lit squares. */
  const draw = useCallback(
    (moment: Moment) => {
      const b = board.current;
      if (!b) return;
      if (log !== null) {
        const at = position(moment);
        b.paint(at, false);
        b.setLabel(
          Copy.endgame.board.moment({
            time: clockDigits(log.toSeconds(at)),
            placed: log.placed[log.indexAt(at)] ?? 0,
            total: playable,
          }),
        );
      }
      const cells =
        moment.pick === null
          ? []
          : log === null
            ? moment.pick.pick.cells
            : litCells(rows[moment.row]);
      b.spotlight(cells.length > 0 ? cells : null);
      b.setRest(moment.pick === null);
    },
    [log, rows, position, playable],
  );

  const choose = useCallback(
    (moment: Moment, announce: boolean) => {
      setCurrent(moment.row);
      if (detailRef.current !== null) setDetail(null);
      else draw(moment);
      if (announce && live.current)
        live.current.textContent = spokenMoment(moment.pick);
    },
    [draw],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      const at = moments.findIndex((m) => m.row === current);
      const next =
        log !== null
          ? moments.find((m) => m.row === stepRow(rows, current, direction))
          : moments[(at + direction + moments.length) % moments.length];
      if (next) choose(next, true);
    },
    [moments, current, log, rows, choose],
  );

  // The board follows the chosen moment: at mount, when the colours change, and when a word's
  // detail gives the board back.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (detail !== null) {
      wasOpen.current = true;
      return;
    }
    const moment = moments.find((m) => m.row === current) ?? end;
    board.current?.invalidate();
    draw(moment);
    if (wasOpen.current) {
      // The detail has gone: focus returns to the chosen moment, never stranded.
      wasOpen.current = false;
      live.current
        ?.closest(".eg-stage")
        ?.querySelector<HTMLElement>('.eg-moment[aria-current="true"]')
        ?.focus({ preventScroll: true });
    }
  }, [detail, people, moments, current, end, draw]);

  const openable = useMemo(
    () => (log === null ? [] : wordsInOrder(rows)),
    [log, rows],
  );
  const openAt = (cell: number): void => {
    const here = openable.filter((w) => w.cells.includes(cell));
    const across = here.find((w) => w.clue.direction === "across") ?? here[0];
    if (across === undefined) return;
    const other = here.find((w) => w !== across);
    const again =
      lastCell.current === cell &&
      detail !== null &&
      wordKey(detail.clue) === wordKey(across.clue);
    lastCell.current = cell;
    setDetail(again && other ? other : across);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const stage = live.current?.closest(".eg-stage");
      if (
        target !== null &&
        target !== document.body &&
        !(stage?.contains(target) ?? false)
      )
        return;
      const open = detailRef.current;
      if (open !== null) {
        const i = openable.indexOf(open);
        if (e.key === "Escape") setDetail(null);
        else if (e.key === "ArrowDown" || e.key === "j")
          setDetail(openable[(i + 1) % openable.length] ?? open);
        else if (e.key === "ArrowUp" || e.key === "k")
          setDetail(
            openable[(i - 1 + openable.length) % openable.length] ?? open,
          );
        else return;
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "j")
        step(1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "k")
        step(-1);
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openable, step]);

  return (
    <EndgameStage
      cols={puzzle.cols}
      rows={puzzle.rows}
      bayLabel={Copy.endgame.moments.name}
      boardProps={
        log === null
          ? {}
          : {
              onClick: (e) => {
                const cell =
                  board.current?.cellAt(e.clientX, e.clientY) ?? null;
                if (cell !== null) openAt(cell);
              },
            }
      }
      board={
        <StageBoard
          ref={board}
          puzzle={puzzle}
          log={log}
          letters={log === null ? letters : undefined}
          colorOf={colorOf}
          dots={dots}
          interactive={log !== null}
          label={Copy.solve.grid.name({ cols: puzzle.cols, rows: puzzle.rows })}
        />
      }
    >
      <div className="sr-only" aria-live="polite" ref={live} />
      <div
        className="eg-play"
        inert={detail !== null}
        style={detail !== null ? { visibility: "hidden" } : undefined}
      >
        <MomentList
          moments={moments}
          current={current}
          people={people}
          onChoose={(moment) => choose(moment, false)}
        />
        {log !== null && (
          <div className="eg-steps">
            <button
              type="button"
              className="eg-btn"
              data-shape="round"
              aria-label={Copy.endgame.step.previous}
              onClick={() => step(-1)}
            >
              <TrackPreviousIcon aria-hidden />
            </button>
            <button
              type="button"
              className="eg-btn"
              data-shape="round"
              aria-label={Copy.endgame.step.next}
              onClick={() => step(1)}
            >
              <TrackNextIcon aria-hidden />
            </button>
          </div>
        )}
      </div>
      {detail !== null && log !== null && (
        <WordDetail
          word={detail}
          clueText={words.get(wordKey(detail.clue))?.text ?? ""}
          log={log}
          people={people}
          picks={picksOfWord(picks, detail)}
          board={board}
          sweep={false}
          backLabel={Copy.endgame.moments.name}
          onClose={() => setDetail(null)}
        />
      )}
    </EndgameStage>
  );
}
