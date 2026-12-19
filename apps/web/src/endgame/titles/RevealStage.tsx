// The titles reveal on a stage: the party TV, or a member's own page when no TV is in the room
// (scene.ts). One composition: the finished board large, a caption band under it, and Anvil's title
// landing big over the board before it settles into the band. The deed's squares lift as bisque
// porcelain and glaze at the name (glaze.ts, Porcelain.tsx); the name lands on the squares in the
// person's colour, and the screen of the person named takes their colour too.
//
// The pure modules decide what shows at the clock's `t`; this draws it. Only transform and opacity
// change over time: the title's big pose is the band's own title moved and scaled by a transform,
// measured once per title, and the board's flinch is a translate.
import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Puzzle } from "../../domain/types";
import { BAND, poseAt, settleAt } from "./anvil";
import type { Pose } from "./anvil";
import { centreOf } from "./ease";
import { tilesOf } from "./glaze";
import { curtainOf, linesOf, mineOf, paintOf } from "./light";
import { RevealBoard } from "./RevealBoard";
import { positionAt } from "./sequence";
import type { Card, Sequence } from "./sequence";

/** The band title's size and the big title's, in the stage's units; the big title is no wider
 * than this share of the stage. */
const BAND_FONT = 4.4;
const BIG_FONT = 9.6;
const BIG_MAX_W = 0.88;
/** How far the board steps back for a reveal, and further under the big title. */
const DIM = 0.84;
const SCRIM = 0.55;

export interface StageProps {
  readonly seq: Sequence;
  /** Seconds on the reveal's clock. */
  readonly t: number;
  readonly reduced: boolean;
  /** The party TV, or a member's page. */
  readonly form: "tv" | "page";
  /** Whose screen this is; null for the TV. */
  readonly self: string | null;
  readonly puzzle: Puzzle;
  readonly letters: ReadonlyMap<number, string>;
  /** Who placed each square, where known: the closing line and the rest wear everyone's colours. */
  readonly writers: ReadonlyMap<number, string> | null;
  readonly nameOf: (userId: string) => string;
  readonly colorOf: (userId: string | null) => string;
  /** Play again lets its person step out of the reveal early; the finish's ceremony and the TV
   * never do. */
  readonly onSkip?: (() => void) | undefined;
}

interface Measure {
  /** From the band title's centre to the board's, in px. */
  readonly dx: number;
  readonly dy: number;
  /** The big pose's scale over the band's. */
  readonly big: number;
  /** The stage's height, in px: the fall and the flinch are shares of it. */
  readonly height: number;
}

/** Names in their colours, a quiet dot between. */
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

/** Who a card's landing names: its people, or for the room's moment, everyone. */
const namedBy = (card: Card, cast: readonly string[]): readonly string[] =>
  card.userIds.length === 0 ? cast : card.userIds;

/** What a screen reader hears: each line as it arrives. */
export function spoken(
  card: Card | null,
  step: string | null,
  cast: readonly string[],
  nameOf: (userId: string) => string,
): string {
  if (card === null) return "";
  if (card.kind === "closing")
    return [card.title, ...cast.map(nameOf)].join(", ");
  if (step === "title") return card.title;
  if (step === "deed" || step === "beat") return card.deed ?? "";
  if (step === "name") return namedBy(card, cast).map(nameOf).join(", ");
  return "";
}

export function RevealStage(props: StageProps) {
  const { seq, t, reduced, puzzle, nameOf, colorOf } = props;
  const pos = positionAt(seq, t);
  const clock = { seq, pos, t, reduced };
  const lines = linesOf(clock);
  const card = pos.card;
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

  // Offsets and rects of untransformed boxes, so the measure is the band's own layout whatever
  // the pose. Once per title, and again on a resize.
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

  const flinch = m === null ? 0 : pose.flinch * m.height;
  const mine = mineOf(clock, props.self);
  const { cols, rows } = puzzle;
  const cast = seq.cast;

  // The name lands on the squares: above them, or under them near the top edge. A moment with no
  // squares names its people in the band instead.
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
  const said = spoken(card, pos.step, cast, nameOf);

  return (
    <div
      ref={stage}
      className="tr-stage"
      data-form={props.form}
      data-testid="titles-reveal"
      style={{ opacity: curtainOf(seq, t) }}
      onClick={props.onSkip}
    >
      <div className="tr-frame">
        {mine > 0 && props.self !== null && (
          <div
            className="tr-mine"
            style={
              { "--who": colorOf(props.self), opacity: mine } as CSSProperties
            }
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
              <RevealBoard
                puzzle={puzzle}
                letters={props.letters}
                paint={paintOf(clock, DIM, props.writers, colorOf)}
                tiles={tilesOf({ ...clock, colorOf })}
              />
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
              {reduced && reveal !== null && pose.cross < 1 ? (
                <>
                  <span
                    ref={text}
                    className="tr-title-text"
                    style={{ opacity: lines.title * pose.cross }}
                  >
                    {title}
                  </span>
                  <span
                    className="tr-title-text tr-title-clone"
                    aria-hidden
                    style={{
                      opacity: lines.title * pose.opacity * (1 - pose.cross),
                      transform: transformAt(1, pose),
                    }}
                  >
                    {title}
                  </span>
                </>
              ) : (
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
              )}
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
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
    </div>
  );
}
