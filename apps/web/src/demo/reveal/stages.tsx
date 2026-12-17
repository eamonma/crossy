// Prototype only (`?demo=reveal`). Round one's three stagings of one title's reveal. Each holds the
// specification (moment.ts lights the board and times the lines the same for all three) and
// differs only in what leads: the type, the board, or the room's faces.
//
//   1a Envelope      The board recedes to a ghost above the words. The title is set large at the
//                    centre, the deed under it, the deed's squares lit in the ghost. At the name,
//                    the title and the squares take the person's colour.
//   1b Spotlight     The board stays large and everything but the deed's squares steps back. Title
//                    and deed run as a caption band under it. The name lands on the squares.
//   1c The company   The board on one side, the title card on the other, the room's faces in a
//                    strip under both, dimmed and equal through the beat. At the name, one face
//                    lights.
//
// Round two hangs three children from 1b (arrive.ts): the title lands big over the dimmed board,
// holds, and settles into Spotlight's band as the deed's squares light. 1b.1 Anvil drops it,
// 1b.2 Stamp presses it, 1b.3 Slam and stay lands it on the band's line and lets the board and
// the deed rise to it. The picker's Faces adds 1c's strip under the words on every node.
import type { CSSProperties, ReactNode } from "react";
import { BAND, poseAt, settleAt } from "./arrive";
import type { Arrival, Pose } from "./arrive";
import { ArrivingTitle } from "./Arriving";
import {
  faceLight,
  heightOf,
  LEAD_TALL,
  LEAD_WIDE,
  linesOf,
  travel,
} from "./moment";
import type { Box, StageCtx } from "./moment";
import { between, centreOf, easeInOut, topOf } from "./paint";
import type { Form } from "./scenes";
import {
  At,
  BoardAt,
  endWords,
  Faces,
  FacesStrip,
  FinishLines,
  MineWash,
  NameOf,
  PlaceCards,
  restBox,
  restContours,
} from "./parts";

export type StageKind = "envelope" | "spotlight" | "company";

/** The laptop's extra height, split above and below the TV's picture. */
const lift = (ctx: StageCtx): number => (ctx.form === "laptop" ? 3.75 : 0);
const down = (b: Box, dy: number): Box => ({ ...b, y: b.y + dy });

/** Where the board is now: from the finish's place to the stage's, then on to the rest. */
function boardBox(ctx: StageCtx, stage: Box): Box {
  const wide = ctx.form !== "phone";
  const lead = down(wide ? LEAD_WIDE : LEAD_TALL, wide ? lift(ctx) : 0);
  const { toStage, toRest } = travel(ctx);
  if (ctx.pos.phase === "rest") return between(stage, restBox(ctx), toRest);
  return between(lead, stage, toStage);
}

/** A card's words for a stage's three slots: a reveal's title, deed and name; an end card's. */
function slots(ctx: StageCtx): {
  title: ReactNode;
  deed: ReactNode;
  name: ReactNode;
  lead: string | null;
} | null {
  const card = ctx.pos.card;
  if (card === null) return null;
  if (card.kind === "reveal")
    return {
      title: card.title,
      deed: card.deed,
      name: ctx.seq.solo ? null : <NameOf ctx={ctx} card={card} />,
      lead: null,
    };
  return endWords(ctx, card);
}

/** The colour the title takes at the name, in the type-led staging. */
const nameColor = (ctx: StageCtx): string | null => {
  const card = ctx.pos.card;
  if (card === null || card.kind !== "reveal" || card.userIds.length !== 1)
    return null;
  return ctx.colorOf(card.userIds[0] ?? null);
};

const mix = (color: string | null, k: number): string | undefined =>
  color === null || k <= 0
    ? undefined
    : `color-mix(in oklch, ${color} ${Math.round(k * 100)}%, var(--rv-ink))`;

// ---- 1a Envelope -----------------------------------------------------------------------------

export function Envelope({ ctx }: { ctx: StageCtx }) {
  const wide = ctx.form !== "phone";
  const stage: Box = wide
    ? down({ x: 48, y: 6.5, w: 24 }, lift(ctx))
    : { x: 12, y: 8, w: 16 };
  const box = boardBox(ctx, stage);
  const lines = linesOf(ctx);
  const words = slots(ctx);
  const solo = ctx.seq.solo;
  // Alone, the title is the reveal and takes the colour as it lands.
  const colorK = solo ? lines.title : lines.name;
  return (
    <div className="rv-stage" data-node="envelope" data-form={ctx.form}>
      <MineWash ctx={ctx} />
      <BoardAt
        ctx={ctx}
        box={box}
        dim={0.8}
        numbers={false}
        contours={restContours(ctx)}
      />
      <FinishLines ctx={ctx} />
      {words !== null && (
        <At
          x={wide ? 8 : 3}
          y={wide ? 33.5 + lift(ctx) : 28}
          w={wide ? 104 : 34}
          className="rv-col rv-env"
        >
          {words.lead !== null && (
            <span className="rv-lead" style={{ opacity: lines.title }}>
              {words.lead}
            </span>
          )}
          {words.title !== null && (
            <span
              className="rv-env-title"
              style={{
                opacity: lines.title,
                color: mix(nameColor(ctx), colorK),
              }}
            >
              {words.title}
            </span>
          )}
          {words.deed !== null && (
            <span className="rv-env-deed" style={{ opacity: lines.deed }}>
              {words.deed}
            </span>
          )}
          {words.name !== null && (
            <span
              className="rv-env-name"
              style={{
                opacity: lines.name,
                transform: `translateY(calc(var(--u) * ${(1 - lines.name) * 1.2}))`,
              }}
            >
              {words.name}
            </span>
          )}
        </At>
      )}
      <FacesStrip
        ctx={ctx}
        y={wide ? 57.5 + lift(ctx) * 2 : 70}
        size={wide ? 4.2 : 4.4}
      />
      <PlaceCards ctx={ctx} />
    </div>
  );
}

// ---- 1b Spotlight, and round two's arrivals -----------------------------------------------------

/** Slam: how far the board sits below its place before it rises to meet the title. */
const SINK: Record<Form, number> = { tv: 6, laptop: 6, phone: 5 };

/** Slam's board: risen (1) or sunk to wait for the next title (0). It sinks in the gap before a
 * reveal and rises with the settle; under Reduce Motion it never moves. */
function riseOf(ctx: StageCtx, pose: Pose): number {
  const { pos, seq, reduced } = ctx;
  if (reduced) return 1;
  const next = seq.cards[pos.index + 1] ?? null;
  if (pos.phase === "lead") return seq.cards[0]?.kind === "reveal" ? 0 : 1;
  if (pos.phase === "rest" || pos.card === null) return 1;
  if (pos.card.kind !== "reveal") return 1;
  if (pos.phase === "gap")
    return next !== null && next.kind === "reveal"
      ? 1 - easeInOut(pos.progress)
      : 1;
  return pose.rise;
}

export function Spotlight({
  ctx,
  arrival,
}: {
  ctx: StageCtx;
  arrival: Arrival;
}) {
  const wide = ctx.form !== "phone";
  const faces = ctx.faces;
  // With Faces on, the board gives up a little height on a wide screen for the strip.
  const stage: Box = wide
    ? down(
        faces ? { x: 38, y: 2, w: 44 } : { x: 34.5, y: 2.5, w: 51 },
        lift(ctx),
      )
    : { x: 2, y: 7, w: 36 };
  const box = boardBox(ctx, stage);
  const lines = linesOf(ctx);
  const words = slots(ctx);
  const card = ctx.pos.card;
  const { cols } = ctx.room.puzzle;
  const cell = box.w / cols;
  const height = heightOf(ctx.form);

  // The title's arrival: only a reveal's title arrives; the end cards' come up as in 1b.
  const reveal = card !== null && card.kind === "reveal" ? card : null;
  const kind: Arrival = reveal === null ? "none" : arrival;
  const titleStep = reveal?.steps.find((x) => x.step === "title");
  const pose =
    reveal === null || titleStep === undefined
      ? BAND
      : poseAt(
          kind,
          ctx.t - reveal.start,
          titleStep.start - reveal.start,
          settleAt(reveal, ctx.seq.solo),
          ctx.reduced,
        );
  const rise = arrival === "slam" ? riseOf(ctx, pose) : 1;
  const sunk = SINK[ctx.form] * (1 - rise) * travel(ctx).toStage;
  const bigNow = kind === "none" ? 0 : ctx.reduced ? 1 - pose.cross : pose.big;

  // The name lands on the squares: above them, or under them near the top edge.
  let tag: ReactNode = null;
  if (
    card !== null &&
    card.kind === "reveal" &&
    !ctx.seq.solo &&
    card.cells.length > 0
  ) {
    const c = centreOf(card.cells, cols);
    const top = topOf(card.cells, cols);
    const bottom = card.cells.reduce(
      (m, s) => Math.max(m, Math.floor(s / cols)),
      0,
    );
    const below = top < 2.5;
    const x = box.x + c.x * cell;
    const y = box.y + (below ? bottom + 1 : top) * cell;
    tag = (
      <div
        className="rv-tag"
        data-below={below || undefined}
        style={
          {
            left: `calc(var(--u) * ${Math.min(Math.max(x, box.x + 8), box.x + box.w - 8)})`,
            top: `calc(var(--u) * ${y})`,
            opacity: lines.name,
            "--k": lines.name,
            "--who": ctx.colorOf(card.userIds[0] ?? null),
          } as CSSProperties
        }
      >
        <NameOf ctx={ctx} card={card} />
      </div>
    );
  }
  const band = wide
    ? {
        x: 6,
        y: (faces ? 48.5 : 56) + lift(ctx) * 1.6,
        w: 108,
      }
    : { x: 2.5, y: 47, w: 35 };
  const boxH = (box.w * ctx.room.puzzle.rows) / cols;
  // The board's layer: the flinch, the stamp's press and the slam's rise, by transform alone.
  const shift = pose.flinch * height + sunk;
  const layer: CSSProperties | undefined =
    shift === 0 && pose.press === 1
      ? undefined
      : {
          transform: `translateY(calc(var(--u) * ${shift})) scale(${pose.press})`,
          transformOrigin: `calc(var(--u) * ${box.x + box.w / 2}) calc(var(--u) * ${box.y + boxH / 2})`,
        };
  return (
    <div className="rv-stage" data-node="spotlight" data-form={ctx.form}>
      <MineWash ctx={ctx} />
      <div className="rv-layer" style={layer}>
        <BoardAt ctx={ctx} box={box} dim={0.84} contours={restContours(ctx)} />
        {tag}
      </div>
      {bigNow > 0 && (
        // The board steps further back under the big title.
        <div
          className="rv-scrim"
          style={{ opacity: 0.55 * bigNow * lines.title }}
        />
      )}
      <FinishLines ctx={ctx} />
      {words !== null && (
        <At x={band.x} y={band.y} w={band.w} className="rv-col rv-spot">
          {words.lead !== null && (
            <span className="rv-lead" style={{ opacity: lines.title }}>
              {words.lead}
            </span>
          )}
          {words.title !== null &&
            (arrival === "none" || typeof words.title !== "string" ? (
              <span className="rv-spot-title" style={{ opacity: lines.title }}>
                {words.title}
              </span>
            ) : (
              <ArrivingTitle
                kind={kind}
                text={words.title}
                opacity={lines.title}
                pose={pose}
                form={ctx.form}
                band={band}
                board={{ cx: box.x + box.w / 2, cy: box.y + boxH / 2 }}
                height={height}
              />
            ))}
          {words.deed !== null && (
            <span
              className="rv-spot-deed"
              style={{
                opacity: lines.deed,
                transform:
                  sunk === 0
                    ? undefined
                    : `translateY(calc(var(--u) * ${sunk}))`,
              }}
            >
              {words.deed}
            </span>
          )}
          {/* An end card's names sit in the band; a reveal's land on the board. */}
          {card !== null && card.kind !== "reveal" && words.name !== null && (
            <span className="rv-spot-names" style={{ opacity: lines.name }}>
              {words.name}
            </span>
          )}
        </At>
      )}
      <FacesStrip
        ctx={ctx}
        y={wide ? 58 + lift(ctx) * 2 : 70}
        size={wide ? 4.2 : 4.4}
      />
      <PlaceCards ctx={ctx} />
    </div>
  );
}

// ---- 1c The company --------------------------------------------------------------------------

export function Company({ ctx }: { ctx: StageCtx }) {
  const wide = ctx.form !== "phone";
  const stage: Box = wide
    ? down({ x: 5, y: 3, w: 46 }, lift(ctx))
    : { x: 7, y: 5, w: 26 };
  const box = boardBox(ctx, stage);
  const lines = linesOf(ctx);
  const words = slots(ctx);
  const card = ctx.pos.card;
  const { toRest } = travel(ctx);
  const phase = ctx.pos.phase;

  // Faces: in their colours through the finish, then dimmed and equal until the name.
  const light = faceLight(ctx, true);
  const facesOpacity = phase === "rest" ? 1 - toRest : 1;
  return (
    <div className="rv-stage" data-node="company" data-form={ctx.form}>
      <MineWash ctx={ctx} />
      <BoardAt ctx={ctx} box={box} dim={0.66} contours={restContours(ctx)} />
      {phase === "lead" && <FinishLines ctx={ctx} />}
      {words !== null && (
        <At
          x={wide ? 57 : 3}
          y={wide ? 8 + lift(ctx) : 34}
          w={wide ? 57 : 34}
          className="rv-col rv-co"
        >
          {words.lead !== null && (
            <span className="rv-lead" style={{ opacity: lines.title }}>
              {words.lead}
            </span>
          )}
          {words.title !== null && (
            <span className="rv-co-title" style={{ opacity: lines.title }}>
              {words.title}
            </span>
          )}
          {words.deed !== null && (
            <span className="rv-co-deed" style={{ opacity: lines.deed }}>
              {words.deed}
            </span>
          )}
          {words.name !== null && (
            <span className="rv-co-name" style={{ opacity: lines.name }}>
              {words.name}
            </span>
          )}
        </At>
      )}
      {(phase !== "rest" || toRest < 1) && (
        <At
          x={0}
          y={wide ? 53.5 + lift(ctx) * 2 : 70}
          w={wide ? 120 : 40}
          className="rv-faces-row"
          style={{ opacity: facesOpacity }}
        >
          <Faces
            ctx={ctx}
            light={light}
            size={wide ? 6.2 : 4.6}
            ring={
              card !== null && card.kind === "reveal" && ctx.pos.step === "beat"
                ? ctx.reduced
                  ? 1
                  : ctx.pos.progress
                : 0
            }
          />
        </At>
      )}
      <PlaceCards ctx={ctx} />
    </div>
  );
}

export const STAGES: Record<
  StageKind,
  (p: { ctx: StageCtx; arrival: Arrival }) => ReactNode
> = {
  envelope: Envelope,
  spotlight: Spotlight,
  company: Company,
};
