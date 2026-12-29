// The screening as a Page (owner ruling 2026-12-19, "page is good for tv endgame"; brand log
// 2026-12-19-tv-word-page). The board stands on the left, the room's lamp. The right column is the
// screening's side (the clock, who moved it, the subtitle) until a member shows a word, when the
// word lifts in place on the board and the column turns into Story's page for it, the phone's word
// view set again for the room: its name and who showed it, the clue, the times, a row for each go
// with the counts as the last, and the tape at the foot. Along the foot, the cast key: every member's face and name in their colour, so the room
// knows who is who without looking down at a phone. The word's people are lit and whoever's go is
// playing wears a ring; in the plain replay, whoever typed in the last half minute of solve clock
// is lit.
//
// One clock moves the lifted word, the rows and the tape (LiftedWord.tsx useWordShow), and the
// story is the phone's own (ScreenPlayer.storyOf). Nothing here decides a fact about the word.
import { RebusText, rebusStyle } from "../../ui/RebusText";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import type { Puzzle } from "../../domain/types";
import { formatDuration } from "../../ui/gameTime";
import { ClueText } from "../../ui/ClueText";
import { FacePhoto } from "../../ui/FacePhoto";
import { Logo } from "../../ui/primitives";
import type { ScreenPlayer, ScreenSnapshot } from "../follower/screen";
import {
  QUIET,
  clockDigits,
  clueLength,
  inkAt,
  squareFaces,
  storyCounts,
  storyTimes,
  tapeOf,
  typedWithin,
} from "../follower/wordPage";
import type { SquareFace, StoryParts, StoryRow } from "../follower/wordPage";
import type { Screening } from "../follower/wordScreening";
import { PAGE, castFit, pageBoard } from "./layout";
import type { Box } from "./layout";
import { Lifted } from "./LiftedWord";
import type { WordShow } from "./LiftedWord";
import { rowTrack } from "./pageRows";
import type { ShownWordLines } from "./screening";
import { ScreeningBoard } from "./ScreeningBoard";
import type { CastMember } from "./strip";
import { restingName } from "./tvColor";

/** The flat mark's size, in TV units, as the other frames set it. */
const MARK_UNITS = 3.4;

export interface ScreeningPageProps {
  readonly puzzle: Puzzle;
  readonly title: string;
  /** One TV unit in px, for the mark. */
  readonly unit: number;
  readonly player: ScreenPlayer;
  readonly replay: ScreenSnapshot;
  readonly shot: "playing" | "paused";
  /** Who moved the replay, in the remote's words. */
  readonly mover: string | null;
  /** The word a member shows, at this frame; null for none. */
  readonly show: WordShow | null;
  /** Its name and who showed it. */
  readonly lines: ShownWordLines | null;
  readonly cast: readonly CastMember[];
  /** A person's colour on the TV (tvColor.ts). */
  colorOf(userId: string | null): string;
  readonly stickers: ReactNode;
  readonly reduced: boolean;
}

export function ScreeningPage(p: ScreeningPageProps) {
  const board = pageBoard(p.puzzle.cols, p.puzzle.rows);
  const show = p.show;
  const story =
    show !== null && show.parts !== null && show.screening !== null
      ? { parts: show.parts, screening: show.screening }
      : null;
  const up = story !== null && show?.phase !== "closing";
  const second = Math.floor(p.replay.clockSeconds);
  const lately = useMemo(
    () => typedWithin(p.player.board, second),
    [p.player, second],
  );
  const people = useMemo(
    () =>
      story === null
        ? null
        : new Set(story.parts.story.keys.map((k) => k.userId)),
    [story?.parts],
  );
  const row = show?.moment?.row ?? null;
  const playing =
    up && row !== null ? (story.parts.rows[row]?.userId ?? null) : null;
  const nameOf = (id: string): string =>
    p.cast.find((m) => m.userId === id)?.name ?? Copy.common.someone;

  return (
    <div
      className="tv-page"
      data-word={up || undefined}
      data-reduced={p.reduced || undefined}
    >
      <div className="tv-head-row tv-page-head" style={place(PAGE.head)}>
        <span className="tv-mark">
          <Logo size={p.unit * MARK_UNITS} withName={false} />
        </span>
        <h1 className="tv-title" data-size="small">
          {p.title}
        </h1>
      </div>

      <div className="tv-board" style={place(board)}>
        <ScreeningBoard
          player={p.player}
          puzzle={p.puzzle}
          colorOf={p.colorOf}
        />
        {p.stickers}
        {show !== null && (
          <Lifted
            show={show}
            puzzle={p.puzzle}
            box={{ w: board.w, h: board.h }}
            colorOf={p.colorOf}
            reduced={p.reduced}
          />
        )}
      </div>

      <div
        className="tv-page-col tv-page-replay tv-screening-side"
        data-row={p.replay.row}
        data-state={p.shot}
        data-off={up || undefined}
        aria-hidden={up || undefined}
        style={place(PAGE.column)}
      >
        <div>
          <div className="tv-clock">
            {formatDuration(p.replay.clockSeconds)}
          </div>
          {p.shot === "paused" && (
            <div className="tv-paused">{Copy.party.screening.paused}</div>
          )}
          {p.mover !== null && (
            <div className="tv-line tv-mover" aria-live="polite">
              {p.mover}
            </div>
          )}
        </div>
        {p.replay.subtitle !== null && p.replay.subtitle !== "" && (
          <p className="tv-page-subtitle" aria-live="polite">
            {p.replay.subtitle}
          </p>
        )}
      </div>

      {story !== null && show !== null && p.lines !== null && (
        <WordStoryPage
          show={show}
          parts={story.parts}
          screening={story.screening}
          lines={p.lines}
          up={up}
          colorOf={p.colorOf}
          nameOf={nameOf}
          unit={p.unit}
        />
      )}

      <CastKey
        cast={p.cast}
        lit={up && people !== null ? people : lately}
        playing={playing}
        colorOf={p.colorOf}
      />
    </div>
  );
}

function place(b: Box): CSSProperties {
  return {
    position: "absolute",
    left: `calc(var(--u) * ${b.x})`,
    top: `calc(var(--u) * ${b.y})`,
    width: `calc(var(--u) * ${b.w})`,
    height: `calc(var(--u) * ${b.h})`,
  };
}

// ---- The cast key -----------------------------------------------------------------------------

/** Every member, always, in their colour, every name whole while two lines hold them (layout.ts
 * castFit). Lit: in the word
 * up, or typing at the replay's moment. The one whose go is playing also wears a ring. The rest
 * rest: the face unlit, the name quieter (tvColor.ts restingName), never faint. */
function CastKey({
  cast,
  lit,
  playing,
  colorOf,
}: {
  cast: readonly CastMember[];
  lit: ReadonlySet<string>;
  playing: string | null;
  colorOf: (userId: string | null) => string;
}) {
  const { form, max } = useMemo(() => castFit(cast.map((m) => m.name)), [cast]);
  return (
    <ul
      className="tv-cast"
      data-form={form}
      style={
        {
          ...place(PAGE.cast),
          ...(max !== null && { "--name-max": `calc(var(--u) * ${max})` }),
        } as CSSProperties
      }
    >
      {cast.map((m) => {
        const color = colorOf(m.userId);
        const on = lit.has(m.userId);
        return (
          <li
            key={m.userId}
            className="tv-cast-who"
            data-lit={on || undefined}
            data-playing={playing === m.userId || undefined}
            style={
              {
                "--who": color,
                "--who-rest": restingName(color),
              } as CSSProperties
            }
          >
            <span className="tv-cast-face" aria-hidden>
              {form === "faces" && (
                <>
                  {m.initial}
                  <FacePhoto avatarUrl={m.avatarUrl} />
                </>
              )}
            </span>
            <span className="tv-cast-name">{m.name}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ---- Story's page -----------------------------------------------------------------------------
// The phone's word view, set again for the room (owner ruling 2026-12-20: mirror the web's word
// view, laid out for the TV). Story's order, top to bottom: the word's name where Story's pager
// names it, the clue as its title, the times, the rows of goes on their track with the counts as
// the last row, and the tape at the foot where Story keeps its bar. What a go shows and how a row
// steps back from the line are the phone's own (goRows.ts, through the follower); the sizes here
// are the TV's.

/** The column's inset for the playing row's bar, the time column, and the gaps between. */
const ROW_INSET = 1.4;
const TIME_W = 7;
const ROW_GAPS = 3;
/** Room for a name beside the squares, two lines of about fourteen letters, before it drops under them. */
const NAME_W = 19;
/** A row's squares: no larger than this, and no smaller than the floor before the name drops. */
const SQUARE_MAX = 4.2;
const SQUARE_FLOOR = 3;

/** The squares' side in units, and whether the name drops under them: a long word keeps its
 * squares readable and gives up the name's place beside them. */
export function rowSquares(n: number): { side: number; stacked: boolean } {
  const width = PAGE.column.w;
  const free = width - ROW_INSET - TIME_W - ROW_GAPS - NAME_W;
  const stacked = free / n < SQUARE_FLOOR;
  return {
    side: stacked
      ? Math.min(SQUARE_MAX, (width - ROW_INSET - TIME_W - 1.5) / n)
      : Math.min(SQUARE_MAX, free / n),
    stacked,
  };
}

/** The clue as Story's title, at the TV's sizes, a step down the scale as it runs long
 * (storyLines.ts clueLength, the phone's own steps). */
export function clueSize(text: string): number {
  const length = clueLength(text);
  return length === "longest" ? 2.5 : length === "long" ? 2.9 : 3.6;
}

function WordStoryPage({
  show,
  parts,
  screening,
  lines,
  up,
  colorOf,
  nameOf,
  unit,
}: {
  show: WordShow;
  parts: StoryParts;
  screening: Screening;
  lines: ShownWordLines;
  up: boolean;
  colorOf: (userId: string | null) => string;
  nameOf: (userId: string) => string;
  unit: number;
}) {
  const times = useMemo(() => storyTimes(parts), [parts]);
  const counts = useMemo(() => storyCounts(parts), [parts]);
  const tape = useMemo(
    () => tapeOf(parts, screening, PAGE.column.w),
    [parts, screening],
  );
  const m = show.moment;
  const { side, stacked } = rowSquares(parts.word.cells.length);
  const head = m === null ? 0 : tape.x(m.head);
  const keys = parts.story.keys;
  return (
    <section
      className="tv-page-col tv-page-word"
      data-off={!up || undefined}
      aria-hidden={!up || undefined}
      aria-label={lines.label}
      style={place(PAGE.column)}
    >
      <header className="tv-page-wordhead">
        <span className="tv-word-label">{lines.label}</span>
        <span className="tv-word-by">{lines.by}</span>
      </header>
      <p
        className="tv-page-clue"
        style={{
          fontSize: `calc(var(--u) * ${clueSize(lines.clue.text ?? "")})`,
        }}
      >
        <ClueText clue={lines.clue} />
      </p>
      <p className="tv-page-facts">
        {times.map((t, i) => (
          <span key={i}>
            {i > 0 && " · "}
            <span className="tv-page-nowrap">{t}</span>
          </span>
        ))}
      </p>
      <GoList
        parts={parts}
        show={show}
        side={side}
        stacked={stacked}
        colorOf={colorOf}
        nameOf={nameOf}
        counts={counts}
        unit={unit}
      />
      <div
        className="tv-page-tape"
        aria-hidden
        style={{ width: `calc(var(--u) * ${PAGE.column.w})` }}
      >
        {tape.ticks.map((t, i) => (
          <i
            key={i}
            data-played={(m !== null && t.x <= head + 1e-6) || undefined}
            style={
              {
                left: `calc(var(--u) * ${t.x})`,
                width: `calc(var(--u) * ${Math.max(0.14, t.w)})`,
                "--who": colorOf(keys[i]?.userId ?? null),
              } as CSSProperties
            }
          />
        ))}
        {m !== null && !m.held && m.head > 0 && (
          <b
            className="tv-page-playhead"
            style={{ left: `calc(var(--u) * ${head})` }}
          />
        )}
      </div>
    </section>
  );
}

type RowState = "ahead" | "now" | "played" | "rest";

function rowState(show: WordShow, i: number): RowState {
  const m = show.moment;
  if (m === null || m.held) return "rest";
  if (m.row === null) return "ahead";
  if (i === m.row) return "now";
  return i < m.row ? "played" : "ahead";
}

/** A row's ink, Story's rule (goRows.ts inkAt): full on the line, stepping back a row away. At
 * rest every row reads in full; before the first keystroke every row waits, quiet. */
function rowInk(show: WordShow, i: number): number {
  const m = show.moment;
  if (m === null || m.held) return 1;
  if (m.row === null) return QUIET;
  return inkAt(i - m.row, 1);
}

/** The rows on their track (pageRows.ts), the playing row kept near the line, and the counts as
 * the last row, as Story ends its page. Every row is one pitch, the box a whole number of them:
 * at rest no row is cut, and no row is ever hidden or shown by itself. */
function GoList({
  parts,
  show,
  side,
  stacked,
  colorOf,
  nameOf,
  counts,
  unit,
}: {
  parts: StoryParts;
  show: WordShow;
  side: number;
  stacked: boolean;
  colorOf: (userId: string | null) => string;
  nameOf: (userId: string) => string;
  counts: string;
  unit: number;
}) {
  const room = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [geo, setGeo] = useState({ pitch: 0, room: 0 });
  const m = show.moment;
  const n = parts.rows.length + 1;
  const target = m === null || m.held ? n - 1 : (m.row ?? 0);
  // Measure the rows as they set themselves, then hold every row to the tallest.
  useLayoutEffect(() => {
    const r = room.current;
    const l = list.current;
    if (r === null || l === null) return;
    l.style.removeProperty("--pitch");
    const pitch = Math.max(
      0,
      ...[...l.children].map((el) => el.getBoundingClientRect().height),
    );
    if (pitch > 0) l.style.setProperty("--pitch", `${pitch}px`);
    const next = { pitch, room: r.clientHeight };
    setGeo((g) => (g.pitch === next.pitch && g.room === next.room ? g : next));
  }, [parts, side, stacked, unit]);
  const track = rowTrack(n, geo.pitch, geo.room, target);
  return (
    <div ref={room} className="tv-page-room">
      <div
        className="tv-page-list"
        data-above={track.first > 0 || undefined}
        data-below={track.first + track.fits < n || undefined}
        style={geo.pitch > 0 ? { height: track.height } : undefined}
      >
        <ol
          ref={list}
          className="tv-page-rows"
          aria-label={Copy.endgame.word.history}
          style={
            {
              transform: `translateY(${-track.y}px)`,
              ...(geo.pitch > 0 ? { "--pitch": `${geo.pitch}px` } : {}),
            } as CSSProperties
          }
        >
          {parts.rows.map((r, i) => (
            <GoRow
              key={r.id}
              row={r}
              state={rowState(show, i)}
              ink={rowInk(show, i)}
              side={side}
              stacked={stacked}
              colorOf={colorOf}
              name={nameOf(r.userId)}
            />
          ))}
          <li className="tv-page-end">{counts}</li>
        </ol>
      </div>
    </div>
  );
}

/** One go as Story's row draws it: its time (two, for a merged row), the word as the go left it
 * in the board's own squares, and who, in their colour. */
function GoRow({
  row,
  state,
  ink,
  side,
  stacked,
  colorOf,
  name,
}: {
  row: StoryRow;
  state: RowState;
  ink: number;
  side: number;
  stacked: boolean;
  colorOf: (userId: string | null) => string;
  name: string;
}) {
  const merged = row.goTo - row.goFrom > 1;
  return (
    <li
      className="tv-page-row"
      data-state={state}
      data-stacked={stacked || undefined}
      style={
        {
          "--who": colorOf(row.userId),
          "--who-rest": restingName(colorOf(row.userId)),
          "--ink": ink.toFixed(3),
        } as CSSProperties
      }
    >
      <span className="tv-page-time">
        {clockDigits(row.at)}
        {merged && (
          <>
            <br />
            {clockDigits(row.last)}
          </>
        )}
      </span>
      <RowSquares
        faces={squareFaces(row.marks, row.userId)}
        side={side}
        colorOf={colorOf}
      />
      <span className="tv-page-who">
        <i className="tv-page-dot" />
        <span className="tv-page-name">{name}</span>
      </span>
    </li>
  );
}

/** The phone's squares (goRows.ts squareFaces, as textParts.tsx Squares draws them), in TV units
 * on the night board. Letters a go left alone sit quiet, a little above the phone's weight so they
 * survive three metres. */
function RowSquares({
  faces,
  side,
  colorOf,
}: {
  faces: readonly SquareFace[];
  side: number;
  colorOf: (userId: string | null) => string;
}) {
  return (
    <span
      className="tv-page-squares"
      aria-hidden
      style={{ "--side": side } as CSSProperties}
    >
      {faces.map((f, i) => (
        <span
          key={i}
          className="tv-page-sq"
          data-k={f.k}
          data-right={f.right}
          style={
            {
              "--c": colorOf(f.owner),
              ...rebusStyle(f.letter),
            } as CSSProperties
          }
        >
          {f.wash && <i className="tv-page-wash" />}
          {f.ring && <i className="tv-page-ring" />}
          <b>
            <RebusText value={f.letter} />
          </b>
        </span>
      ))}
    </span>
  );
}
