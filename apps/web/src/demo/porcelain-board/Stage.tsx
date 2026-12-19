// Prototype, throwaway: RevealStage's composition (endgame/titles/RevealStage.tsx) with the board
// drawn by the prototype, so the finish, the titles and the rest are one picture on one clock. The
// title's Anvil, the band, the tag and the screen's own colour are the shipped modules, unchanged.
// On a quiet phone there is no stage: the board alone, and at its owner's name the quiet card.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Puzzle } from "../../domain/types";
import { BAND, poseAt, settleAt } from "../../endgame/titles/anvil";
import type { Pose } from "../../endgame/titles/anvil";
import { centreOf } from "../../endgame/titles/ease";
import { linesOf, mineOf } from "../../endgame/titles/light";
import type { Card, Sequence } from "../../endgame/titles/sequence";
import { Board } from "./Board";
import { CanvasBoard } from "./CanvasBoard";
import type { Frame } from "./directions";

const BAND_FONT = 4.4;
const BIG_FONT = 9.6;
const BIG_MAX_W = 0.88;
const SCRIM = 0.55;

interface Measure {
  readonly dx: number;
  readonly dy: number;
  readonly big: number;
  readonly height: number;
}

function Names({
  ids,
  nameOf,
  colorOf,
}: {
  ids: readonly string[];
  nameOf: (userId: string) => string;
  colorOf: (userId: string | null) => string;
}) {
  return (
    <>
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && <span className="tr-sep"> · </span>}
          <span style={{ color: colorOf(id) }}>{nameOf(id)}</span>
        </span>
      ))}
    </>
  );
}

const namedBy = (card: Card, cast: readonly string[]): readonly string[] =>
  card.userIds.length === 0 ? cast : card.userIds;

export function Stage({
  seq,
  t,
  reduced,
  form,
  self,
  puzzle,
  letters,
  nameOf,
  colorOf,
  frame,
  moon,
  canvas,
  dark,
}: {
  seq: Sequence;
  t: number;
  reduced: boolean;
  form: "tv" | "page";
  self: string | null;
  puzzle: Puzzle;
  letters: ReadonlyMap<number, string>;
  nameOf: (userId: string) => string;
  colorOf: (userId: string | null) => string;
  frame: Frame;
  moon: number;
  /** Draw the board into one canvas in place of the SVG, for the cost. */
  canvas: boolean;
  dark: boolean;
}) {
  const pos = frame.pos;
  const clock = { seq, pos, t, reduced };
  const lines = linesOf(clock);
  const card = frame.stage ? pos.card : null;
  const reveal = card !== null && card.kind === "reveal" ? card : null;
  const titleStep = reveal?.steps.find((s) => s.step === "title");
  const pose: Pose =
    reveal === null || titleStep === undefined
      ? BAND
      : poseAt(
          t - reveal.start,
          titleStep.start - reveal.start,
          settleAt(reveal, seq.solo),
          reduced,
        );
  const bigNow = reveal === null ? 0 : reduced ? 1 - pose.cross : pose.big;

  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const titleBox = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(0);
  const [m, setM] = useState<Measure | null>(null);

  useLayoutEffect(() => {
    const el = stage.current;
    if (el === null || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSize((n) => n + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const titleText = reveal?.title ?? null;
  useLayoutEffect(() => {
    const s = stage.current?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    const tb = titleBox.current?.getBoundingClientRect();
    const w = text.current?.offsetWidth ?? 0;
    if (!s || !b || !tb || w <= 0 || s.width <= 0) {
      setM(null);
      return;
    }
    const big = Math.min(BIG_FONT / BAND_FONT, (s.width * BIG_MAX_W) / w);
    setM({
      dx: b.left + b.width / 2 - (tb.left + tb.width / 2),
      dy: b.top + b.height / 2 - (tb.top + tb.height / 2),
      big: Math.max(1, big),
      height: s.height,
    });
  }, [titleText, size]);

  const transformAt = (b: number, p: Pose): string | undefined => {
    if (m === null) return undefined;
    if (b <= 0 && p.drop === 0 && p.sx === 1 && p.sy === 1) return undefined;
    const k = 1 + (m.big - 1) * b;
    return `translate(${m.dx * b}px, ${m.dy * b + p.drop * m.height}px) scale(${k * p.sx}, ${k * p.sy})`;
  };

  const flinch = m === null || !frame.stage ? 0 : pose.flinch * m.height;
  const mine = frame.stage ? mineOf(clock, self) : 0;
  const { cols, rows } = puzzle;
  const cast = seq.cast;

  let tag: ReactNode = null;
  let bandNames: readonly string[] | null = null;
  if (card !== null && card.kind === "closing" && !seq.solo) bandNames = cast;
  if (reveal !== null && !seq.solo && lines.name > 0) {
    const ids = namedBy(reveal, cast);
    if (reveal.cells.length === 0) bandNames = ids;
    else {
      const c = centreOf(reveal.cells, cols);
      const top = reveal.cells.reduce(
        (lo, s) => Math.min(lo, Math.floor(s / cols)),
        Infinity,
      );
      const bottom = reveal.cells.reduce(
        (hi, s) => Math.max(hi, Math.floor(s / cols)),
        0,
      );
      const below = top < 2.5;
      tag = (
        <div
          className="tr-tag"
          data-below={below || undefined}
          style={
            {
              left: `${Math.min(85, Math.max(15, (c.x / cols) * 100))}%`,
              top: `${((below ? bottom + 1 : top) / rows) * 100}%`,
              opacity: lines.name,
              "--k": lines.name,
              "--who":
                reveal.userIds.length === 1
                  ? colorOf(reveal.userIds[0]!)
                  : "var(--tr-ink)",
            } as CSSProperties
          }
        >
          <Names ids={ids} nameOf={nameOf} colorOf={colorOf} />
        </div>
      );
    }
  }

  const title = card?.title ?? null;

  // The quiet phone: its owner's colour and the title they earned, at their name, over the board.
  let quiet: ReactNode = null;
  if (!frame.stage && self !== null) {
    const qc = pos.card;
    const own =
      qc !== null &&
      qc.kind === "reveal" &&
      !seq.solo &&
      qc.userIds.includes(self)
        ? lines.name
        : 0;
    if (own > 0 && qc !== null)
      quiet = (
        <div
          className="tr-quiet"
          style={{ "--who": colorOf(self) } as CSSProperties}
        >
          <div className="tr-mine" style={{ opacity: own }} />
          <div
            className="tr-quiet-card"
            style={{
              opacity: own,
              transform: reduced ? undefined : `scale(${0.94 + 0.06 * own})`,
            }}
          >
            <span className="tr-quiet-name">{nameOf(self)}</span>
            <span className="tr-quiet-title">{qc.title}</span>
          </div>
        </div>
      );
  }

  return (
    <div ref={stage} className="tr-stage" data-form={form}>
      <div className="tr-frame">
        {mine > 0 && self !== null && (
          <div
            className="tr-mine"
            style={{ "--who": colorOf(self), opacity: mine } as CSSProperties}
          />
        )}
        <div className="tr-area">
          <div
            ref={box}
            className="tr-box"
            style={{ "--aspect": `${cols} / ${rows}` } as CSSProperties}
          >
            <div
              className="tr-layer"
              style={
                flinch === 0
                  ? undefined
                  : { transform: `translateY(${flinch}px)` }
              }
            >
              {canvas ? (
                <CanvasBoard
                  puzzle={puzzle}
                  letters={letters}
                  frame={frame}
                  moon={moon}
                  dark={dark}
                />
              ) : (
                <Board
                  puzzle={puzzle}
                  letters={letters}
                  frame={frame}
                  moon={moon}
                />
              )}
              {tag}
            </div>
          </div>
        </div>
        {bigNow > 0 && (
          <div
            className="tr-scrim"
            style={{ opacity: SCRIM * bigNow * lines.title }}
          />
        )}
        <div className="tr-band">
          {title !== null && (
            <span
              ref={titleBox}
              className="tr-title"
              data-big={bigNow > 0 || undefined}
            >
              <span
                ref={text}
                className="tr-title-text"
                style={{
                  opacity: lines.title * (reveal === null ? 1 : pose.opacity),
                  transform:
                    reveal === null ? undefined : transformAt(pose.big, pose),
                }}
              >
                {title}
              </span>
            </span>
          )}
          {card?.deed != null && (
            <span className="tr-deed" style={{ opacity: lines.deed }}>
              {card.deed}
            </span>
          )}
          {bandNames !== null && (
            <span className="tr-names" style={{ opacity: lines.name }}>
              <Names ids={bandNames} nameOf={nameOf} colorOf={colorOf} />
            </span>
          )}
        </div>
      </div>
      {quiet}
    </div>
  );
}
