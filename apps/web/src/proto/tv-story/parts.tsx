// PROTOTYPE (tv-story): throwaway, imported by nothing in production.
//
// The pieces every layout shares: the cast key (Roll call's faces, lit or resting), Story's rows
// as the TV draws them, the tape, and the word's head. All in TV units, nothing under 2.25.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Copy } from "@crossy/copy/web";
import { ClueText } from "../../ui/ClueText";
import { clockDigits } from "../../endgame/sentences";
import type { Mark, StoryRow } from "../../endgame/wordStory";
import type { CastMember, WordView } from "./model";

// ---- The cast key ---------------------------------------------------------------------------

/** Every member, always, in their colour. Lit: in the word now up, or typing at the replay's
 * moment. The one whose go is playing also wears a ring. The rest rest: unlit, quiet. */
export function CastKey({
  members,
  lit,
  now,
  form,
  style,
}: {
  members: readonly CastMember[];
  lit: ReadonlySet<string>;
  now: string | null;
  form: "row" | "column";
  style?: CSSProperties;
}) {
  return (
    <ul className="ps-cast" data-form={form} style={style}>
      {members.map((m) => (
        <li
          key={m.userId}
          className="ps-cast-who"
          data-lit={lit.has(m.userId) || undefined}
          data-now={now === m.userId || undefined}
          style={{ "--who": m.color } as CSSProperties}
        >
          <span className="ps-cast-face" aria-hidden>
            {m.initial}
          </span>
          <span className="ps-cast-name">{m.name}</span>
        </li>
      ))}
    </ul>
  );
}

// ---- Story's rows ---------------------------------------------------------------------------

export type RowState = "ahead" | "now" | "played" | "rest";

export function rowState(w: WordView, i: number): RowState {
  const m = w.moment;
  if (m === null || m.held) return "rest";
  if (m.row === null) return "ahead";
  if (i === m.row) return "now";
  return i < m.row ? "played" : "ahead";
}

/** One go as Story's row draws it: its time (two, for a merged row), the word as the go left it in
 * the board's own squares, and who, in their colour. */
export function GoRow({
  w,
  row,
  i,
  side,
  stacked = false,
}: {
  w: WordView;
  row: StoryRow;
  i: number;
  /** Square side, in units. */
  side: number;
  /** The name goes under the squares. */
  stacked?: boolean;
}) {
  const merged = row.goTo - row.goFrom > 1;
  return (
    <li
      className="ps-row"
      data-state={rowState(w, i)}
      data-stacked={stacked || undefined}
      style={{ "--who": w.colorOf(row.userId) } as CSSProperties}
    >
      <span className="ps-row-time">
        {clockDigits(row.at)}
        {merged && (
          <>
            <br />
            {clockDigits(row.last)}
          </>
        )}
      </span>
      <RowSquares
        marks={row.marks}
        side={side}
        by={row.userId}
        colorOf={w.colorOf}
      />
      <span className="ps-row-who">
        <i className="ps-dot" />
        <span className="ps-row-name">{w.nameOf(row.userId)}</span>
      </span>
    </li>
  );
}

/** The phone's `Squares` (endgame/textParts.tsx), in TV units on the night board. Letters a go left
 * alone sit quiet, a bit above the phone's 0.2 so they survive three metres. */
export function RowSquares({
  marks,
  side,
  by,
  colorOf,
}: {
  marks: readonly Mark[];
  side: number;
  by: string;
  colorOf: (id: string | null) => string;
}) {
  return (
    <span
      className="ps-squares"
      aria-hidden
      style={{ "--side": side } as CSSProperties}
    >
      {marks.map((m, i) => {
        const letter = m.k === "empty" ? "" : m.letter;
        const colour = m.k === "stands" ? colorOf(m.by) : colorOf(by);
        return (
          <span
            key={i}
            className="ps-sq"
            data-k={m.k}
            data-right={
              m.k !== "empty" && m.k !== "erased"
                ? String(m.correct)
                : undefined
            }
            data-long={letter.length > 1 || undefined}
            style={{ "--c": colour } as CSSProperties}
          >
            {m.k === "typed" && m.correct && <i className="ps-sq-wash" />}
            {m.k === "typed" && !m.correct && <i className="ps-sq-ring" />}
            <b>{letter}</b>
          </span>
        );
      })}
    </span>
  );
}

/** The rows, kept so the row on the playhead stands at `line` of the list's height. A list that
 * fits never moves. */
export function GoList({
  w,
  side,
  stacked,
  line = 0.4,
  style,
}: {
  w: WordView;
  side: number;
  stacked?: boolean;
  line?: number;
  style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [y, setY] = useState(0);
  const [over, setOver] = useState(false);
  const target = w.moment?.held
    ? w.parts.rows.length - 1
    : (w.moment?.row ?? 0);
  useLayoutEffect(() => {
    const b = box.current;
    const l = list.current;
    if (b === null || l === null) return;
    const over = l.scrollHeight - b.clientHeight;
    setOver(over > 0);
    if (over <= 0) return setY(0);
    const el = l.children[target] as HTMLElement | undefined;
    if (el === undefined) return;
    const want = el.offsetTop + el.offsetHeight / 2 - b.clientHeight * line;
    setY(Math.max(0, Math.min(over, want)));
  }, [target, line, w.parts]);
  return (
    <div
      ref={box}
      className="ps-list"
      data-over={over || undefined}
      data-top={y > 0 || undefined}
      style={style}
    >
      <ol
        ref={list}
        className="ps-rows"
        aria-label={Copy.endgame.word.history}
        style={{ transform: `translateY(${-y}px)` }}
      >
        {w.parts.rows.map((r, i) => (
          <GoRow
            key={r.id}
            w={w}
            row={r}
            i={i}
            side={side}
            stacked={stacked === true}
          />
        ))}
      </ol>
    </div>
  );
}

// ---- The tape -------------------------------------------------------------------------------

/** Story's tape: one tick a keystroke in its typist's colour, cut into goes; the playhead lights
 * them as they land. */
export function Tape({
  w,
  width,
  style,
}: {
  w: WordView;
  /** In units. */
  width: number;
  style?: CSSProperties;
}) {
  const tape = w.tape(width);
  const head = w.moment === null ? 0 : tape.x(w.moment.head);
  const keys = w.parts.story.keys;
  return (
    <div
      className="ps-tape"
      aria-hidden
      style={{ width: `calc(var(--u) * ${width})`, ...style }}
    >
      {tape.ticks.map((t, i) => (
        <i
          key={i}
          data-played={t.x <= head + 1e-6 || undefined}
          style={
            {
              left: `calc(var(--u) * ${t.x})`,
              width: `calc(var(--u) * ${Math.max(0.14, t.w)})`,
              "--who": w.colorOf(keys[i]?.userId ?? null),
            } as CSSProperties
          }
        />
      ))}
      {w.moment !== null && !w.moment.held && w.moment.head > 0 && (
        <b
          className="ps-playhead"
          style={{ left: `calc(var(--u) * ${head})` }}
        />
      )}
    </div>
  );
}

// ---- The word's head ------------------------------------------------------------------------

/** The clue as a title, a step down the scale only when it runs long (Story's web rule). */
export function clueSize(text: string, roomy: number): number {
  const n = text.length;
  return n <= 50
    ? roomy
    : n <= 110
      ? roomy * 0.85
      : Math.max(2.25, roomy * 0.75);
}

export function Clue({
  w,
  size,
  lines,
  style,
}: {
  w: WordView;
  size: number;
  lines?: number;
  style?: CSSProperties;
}) {
  return (
    <p
      className="ps-clue"
      style={
        {
          fontSize: `calc(var(--u) * ${clueSize(w.clue.text ?? "", size)})`,
          ...(lines === undefined ? {} : { "--lines": lines }),
          ...style,
        } as CSSProperties
      }
      data-clamp={lines !== undefined || undefined}
    >
      <ClueText clue={w.clue} />
    </p>
  );
}

export function Times({ w, style }: { w: WordView; style?: CSSProperties }) {
  return (
    <p className="ps-times" style={style}>
      {w.times.map((t, i) => (
        <span key={i}>
          {i > 0 && " · "}
          <span className="ps-nowrap">{t}</span>
        </span>
      ))}
    </p>
  );
}

export function Counts({ w, style }: { w: WordView; style?: CSSProperties }) {
  return (
    <p className="ps-counts" style={style}>
      {w.counts}
    </p>
  );
}
