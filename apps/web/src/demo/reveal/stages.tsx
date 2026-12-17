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
import type { CSSProperties, ReactNode } from "react";
import { LEAD_TALL, LEAD_WIDE, linesOf, travel } from "./moment";
import type { Box, StageCtx } from "./moment";
import { between, centreOf, topOf } from "./paint";
import {
  At,
  BoardAt,
  endWords,
  Faces,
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
      <PlaceCards ctx={ctx} />
    </div>
  );
}

// ---- 1b Spotlight ----------------------------------------------------------------------------

export function Spotlight({ ctx }: { ctx: StageCtx }) {
  const wide = ctx.form !== "phone";
  const stage: Box = wide
    ? down({ x: 34.5, y: 2.5, w: 51 }, lift(ctx))
    : { x: 2, y: 7, w: 36 };
  const box = boardBox(ctx, stage);
  const lines = linesOf(ctx);
  const words = slots(ctx);
  const card = ctx.pos.card;
  const { cols } = ctx.room.puzzle;
  const cell = box.w / cols;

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
    ? { x: 6, y: 56 + lift(ctx) * 1.6, w: 108 }
    : { x: 2.5, y: 47, w: 35 };
  return (
    <div className="rv-stage" data-node="spotlight" data-form={ctx.form}>
      <MineWash ctx={ctx} />
      <BoardAt ctx={ctx} box={box} dim={0.84} contours={restContours(ctx)} />
      <FinishLines ctx={ctx} />
      {tag}
      {words !== null && (
        <At x={band.x} y={band.y} w={band.w} className="rv-col rv-spot">
          {words.lead !== null && (
            <span className="rv-lead" style={{ opacity: lines.title }}>
              {words.lead}
            </span>
          )}
          {words.title !== null && (
            <span className="rv-spot-title" style={{ opacity: lines.title }}>
              {words.title}
            </span>
          )}
          {words.deed !== null && (
            <span className="rv-spot-deed" style={{ opacity: lines.deed }}>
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
  const { toStage, toRest } = travel(ctx);
  const phase = ctx.pos.phase;

  // Faces: in their colours through the finish, then dimmed and equal through every title until
  // the name lights one. The end cards light whom they name; the rest lets them go.
  const light = (id: string): number => {
    if (phase === "lead") return 1 - toStage;
    if (phase === "rest") return 0;
    if (card === null) return 0;
    if (card.kind === "reveal")
      return card.userIds.includes(id)
        ? ctx.seq.solo
          ? lines.title
          : lines.name
        : 0;
    return card.userIds.includes(id)
      ? lines.name
      : card.kind === "room"
        ? 0.35 * lines.title
        : 0;
  };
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

export const STAGES: Record<StageKind, (p: { ctx: StageCtx }) => ReactNode> = {
  envelope: Envelope,
  spotlight: Spotlight,
  company: Company,
};
