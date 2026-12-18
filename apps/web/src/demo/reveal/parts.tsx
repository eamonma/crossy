// Prototype only (`?demo=reveal`). The pieces every node's stage is built from: the board in its
// box, names in their colours, the room's faces, the finish's own lines, the end cards' words, and
// the rest, Place cards, the same on every node and every surface.
import type { CSSProperties, ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import finishFrontRow from "../../party/tv/front-row/front-row-finish-400.webp";
import { formatDuration } from "../../ui/gameTime";
import { stack, sideOf } from "../titles/wings";
import { Board } from "./Board";
import type { Contour } from "./Board";
import { tilesOf } from "./glaze";
import { faceLight, linesOf, paintOf, travel } from "./moment";
import type { Box, StageCtx } from "./moment";
import { centreOf, fade } from "./paint";
import { PROTO_LEAD } from "./sequence";
import type { Card } from "./sequence";

/** A block placed in the stage's units. */
export function At({
  x,
  y,
  w,
  h,
  children,
  className,
  style,
}: {
  x: number;
  y: number;
  w?: number;
  h?: number;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div
      className={`rv-at ${className ?? ""}`}
      style={{
        left: `calc(var(--u) * ${x})`,
        top: `calc(var(--u) * ${y})`,
        width: w === undefined ? undefined : `calc(var(--u) * ${w})`,
        height: h === undefined ? undefined : `calc(var(--u) * ${h})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** The board in its box. */
export function BoardAt({
  ctx,
  box,
  dim,
  contours,
  numbers = true,
}: {
  ctx: StageCtx;
  box: Box;
  dim: number;
  contours?: readonly Contour[];
  numbers?: boolean;
}) {
  const { puzzle } = ctx.room;
  return (
    <At x={box.x} y={box.y} w={box.w} h={(box.w * puzzle.rows) / puzzle.cols}>
      <Board
        puzzle={puzzle}
        letters={ctx.room.letters}
        paint={paintOf(ctx, dim)}
        contours={contours ?? []}
        numbers={numbers}
        tiles={ctx.tiles === "glaze" ? tilesOf(ctx) : []}
        porcelain={ctx.porcelain ?? "render"}
      />
    </At>
  );
}

/** Names in their colours, a quiet dot between. */
export function Names({
  ctx,
  ids,
  className,
}: {
  ctx: StageCtx;
  ids: readonly string[];
  className?: string;
}) {
  return (
    <span className={className}>
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && <span className="rv-sep"> · </span>}
          <span style={{ color: ctx.colorOf(id) }}>{ctx.nameOf(id)}</span>
        </span>
      ))}
    </span>
  );
}

/** The room's faces, every one the same size: `light` says how far each is lit in its colour. */
export function Faces({
  ctx,
  light,
  size,
  names = true,
  ring = 0,
}: {
  ctx: StageCtx;
  light: (userId: string) => number;
  size: number;
  names?: boolean;
  /** A neutral ring every face wears alike, 0 to 1: the room waiting. */
  ring?: number;
}) {
  return (
    <div
      className="rv-faces"
      style={{ gap: `calc(var(--u) * ${size * 0.55})` }}
    >
      {ctx.room.members.map((m) => {
        const k = light(m.userId);
        return (
          <div key={m.userId} className="rv-face-col">
            <span
              className="rv-face"
              style={
                {
                  width: `calc(var(--u) * ${size})`,
                  height: `calc(var(--u) * ${size})`,
                  fontSize: `calc(var(--u) * ${size * 0.42})`,
                  "--who": ctx.colorOf(m.userId),
                  "--k": k,
                  "--ring": ring * (1 - k),
                  transform: `scale(${1 + 0.1 * k})`,
                } as CSSProperties
              }
            >
              {m.initial}
            </span>
            {names && (
              <span
                className="rv-face-name"
                style={
                  {
                    fontSize: `calc(var(--u) * ${Math.max(1.4, size * 0.26)})`,
                    "--who": ctx.colorOf(m.userId),
                    "--k": k,
                  } as CSSProperties
                }
              >
                {m.name}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The picker's Faces: 1c's strip of the room's faces, under a node's words. It comes in dark as
 * the board reaches the stage, stays dimmed and equal through every title, and lights one face
 * only at its name; the rest lets it go. */
export function FacesStrip({
  ctx,
  y,
  size,
}: {
  ctx: StageCtx;
  y: number;
  size: number;
}) {
  if (!ctx.faces) return null;
  const { toStage, toRest } = travel(ctx);
  const phase = ctx.pos.phase;
  const opacity =
    phase === "lead" ? toStage : phase === "rest" ? 1 - toRest : 1;
  if (opacity <= 0) return null;
  const card = ctx.pos.card;
  const wide = ctx.form !== "phone";
  return (
    <At
      x={0}
      y={y}
      w={wide ? 120 : 40}
      className="rv-faces-row"
      style={{ opacity }}
    >
      <Faces
        ctx={ctx}
        light={faceLight(ctx)}
        size={size}
        ring={
          card !== null && card.kind === "reveal" && ctx.pos.step === "beat"
            ? ctx.reduced
              ? 1
              : ctx.pos.progress
            : 0
        }
      />
    </At>
  );
}

/** The finish's own lines, the same on every node: who solved it and in what time; on the TV,
 * Front row beside the board. */
export function FinishLines({ ctx }: { ctx: StageCtx }) {
  const { finish } = linesOf(ctx);
  if (finish <= 0) return null;
  const solved = Copy.completion.solved({
    company: ctx.room.members.length > 1 ? "together" : "solo",
  });
  const time = formatDuration(ctx.room.finishSeconds);
  if (ctx.form === "phone")
    return (
      <At x={3} y={7} w={34} style={{ opacity: finish }} className="rv-finish">
        <span className="rv-finish-solved">{solved}</span>
        <span className="rv-finish-time">{time}</span>
      </At>
    );
  const oy = ctx.form === "laptop" ? 3.75 : 0;
  return (
    <>
      {ctx.form === "tv" && (
        <At x={5} y={8 + oy} w={25} h={30} style={{ opacity: finish }}>
          <img className="rv-frontrow" src={finishFrontRow} alt="" />
        </At>
      )}
      <At
        x={5}
        y={43 + oy}
        w={26}
        style={{ opacity: finish }}
        className="rv-finish-room"
      >
        {ctx.room.name}
      </At>
      <At
        x={89}
        y={8 + oy}
        w={26}
        style={{ opacity: finish }}
        className="rv-finish rv-finish-right"
      >
        <span className="rv-finish-solved">{solved}</span>
        <span className="rv-finish-time">{time}</span>
      </At>
    </>
  );
}

/** What an end card says in a stage's title, deed and name slots. */
export function endWords(
  ctx: StageCtx,
  card: Card,
): {
  title: ReactNode;
  deed: ReactNode;
  name: ReactNode;
  lead: string | null;
} {
  if (card.kind === "room")
    return { title: card.title, deed: card.deed, name: null, lead: null };
  if (card.kind === "bows")
    return {
      title: null,
      deed: null,
      name: <Names ctx={ctx} ids={card.userIds} />,
      lead: PROTO_LEAD.bows,
    };
  return {
    title: card.title,
    deed: formatDuration(ctx.room.finishSeconds),
    name: ctx.seq.solo ? null : <Names ctx={ctx} ids={card.userIds} />,
    lead: null,
  };
}

/** The name a reveal lands: one person, two or more together, or for the room's moment, which
 * names nobody, the whole cast. */
export function NameOf({ ctx, card }: { ctx: StageCtx; card: Card }) {
  const ids =
    card.userIds.length === 0
      ? ctx.room.members.map((m) => m.userId)
      : card.userIds;
  return <Names ctx={ctx} ids={ids} />;
}

/** This screen's owner, named: the screen's ground takes their colour. */
export function MineWash({ ctx }: { ctx: StageCtx }) {
  const { name } = linesOf(ctx);
  if (!ctx.mine || ctx.self === null) return null;
  return (
    <div
      className="rv-mine"
      style={{ "--who": ctx.colorOf(ctx.self), opacity: name } as CSSProperties}
    />
  );
}

// ---- Place cards: the rest, on every node and every surface -----------------------------------

const REST_WIDE: Box = { x: 37, y: 7.5, w: 46 };
const REST_TALL: Box = { x: 6, y: 7, w: 28 };

export const restBox = (ctx: StageCtx): Box => {
  if (ctx.form === "phone") return REST_TALL;
  return ctx.form === "laptop"
    ? { ...REST_WIDE, y: REST_WIDE.y + 3.75 }
    : REST_WIDE;
};

/** The titles at rest, each beside the squares that earned it. */
export function PlaceCards({ ctx }: { ctx: StageCtx }) {
  const { toRest } = travel(ctx);
  if (ctx.pos.phase !== "rest") return null;
  const reveals = ctx.seq.cards.filter((c) => c.kind === "reveal");
  const room = ctx.seq.cards.find((c) => c.kind === "room") ?? null;
  const { cols, rows } = ctx.room.puzzle;
  const box = restBox(ctx);
  const boxH = (box.w * rows) / cols;
  const show = fade(ctx.pos.since, 0.5, 0.6, ctx.reduced) * toRest;
  const colorFor = (c: Card): string => ctx.colorOf(c.userIds[0] ?? null);

  if (ctx.form === "phone")
    return (
      <>
        {room !== null && (
          <At
            x={3}
            y={2}
            w={34}
            className="rv-rest-room"
            style={{ opacity: show }}
          >
            {room.title}
          </At>
        )}
        <At x={3} y={box.y + boxH + 2.5} w={34} style={{ opacity: show }}>
          <div className="rv-rest-list">
            {reveals.map((c, i) => (
              <div
                key={i}
                className="rv-rest-row"
                style={{ "--who": colorFor(c) } as CSSProperties}
              >
                <span className="rv-rest-title">{c.title}</span>
                <Names ctx={ctx} ids={c.userIds} className="rv-rest-names" />
              </div>
            ))}
          </div>
        </At>
      </>
    );

  // Wide: each card in the wing on its squares' side, as near their height as the others allow,
  // tied to them by a hairline.
  const WING = 27;
  const GAP = 3;
  const centres = reveals.map((c) => centreOf(c.cells, cols));
  const sides = sideOf(
    centres.map((c) => c.x / cols),
    4,
  );
  const height = 5.6;
  const tops = new Array<number>(reveals.length).fill(0);
  for (const side of ["left", "right"] as const) {
    const idx = reveals.map((_, i) => i).filter((i) => sides[i] === side);
    const ts = stack(
      idx.map((i) => ({
        anchor: box.y + (centres[i]!.y / rows) * boxH,
        height,
      })),
      box.y,
      box.y + boxH,
      1.2,
    );
    idx.forEach((i, j) => (tops[i] = ts[j] ?? 0));
  }
  const cell = box.w / cols;
  return (
    <>
      <svg
        className="rv-leaders"
        viewBox={`0 0 120 ${ctx.form === "laptop" ? 75 : 67.5}`}
        style={{ opacity: show }}
        aria-hidden
      >
        {reveals.map((c, i) => {
          const left = sides[i] === "left";
          // The square of the title nearest its wing.
          let near = c.cells[0] ?? 0;
          for (const s of c.cells)
            if (left ? s % cols < near % cols : s % cols > near % cols)
              near = s;
          const nx = box.x + ((near % cols) + (left ? 0 : 1)) * cell;
          const ny = box.y + (Math.floor(near / cols) + 0.5) * cell;
          const x0 = left ? box.x - GAP + 0.4 : box.x + box.w + GAP - 0.4;
          const y0 = tops[i]! + height / 2;
          return (
            <g key={i} style={{ stroke: colorFor(c) }}>
              <path
                className="rv-leader"
                d={`M${x0} ${y0} C ${(x0 + nx) / 2} ${y0}, ${(x0 + nx) / 2} ${ny}, ${nx} ${ny}`}
              />
              <circle
                className="rv-leader-dot"
                cx={nx}
                cy={ny}
                r={0.35}
                style={{ fill: colorFor(c) }}
              />
            </g>
          );
        })}
      </svg>
      {reveals.map((c, i) => {
        const left = sides[i] === "left";
        return (
          <At
            key={i}
            x={left ? box.x - GAP - WING : box.x + box.w + GAP}
            y={tops[i]!}
            w={WING}
            h={height}
            className="rv-place"
            style={{ textAlign: left ? "right" : "left", opacity: show }}
          >
            <span className="rv-place-title">{c.title}</span>
            <Names ctx={ctx} ids={c.userIds} className="rv-place-names" />
          </At>
        );
      })}
      {room !== null && (
        <At
          x={20}
          y={box.y + boxH + 2.2}
          w={80}
          className="rv-rest-room"
          style={{ opacity: show }}
        >
          {room.title}
          <span className="rv-rest-room-detail">{room.deed}</span>
        </At>
      )}
    </>
  );
}

/** The rest's outlines: each title's squares in its colour. */
export function restContours(ctx: StageCtx): Contour[] {
  // Under Glaze the earned squares are glazed tiles: the glaze is their outline.
  if (ctx.pos.phase !== "rest" || ctx.tiles === "glaze") return [];
  const k = travel(ctx).toRest;
  return ctx.seq.cards
    .filter((c) => c.kind === "reveal")
    .map((c) => ({
      cells: c.cells,
      color: ctx.colorOf(c.userIds[0] ?? null),
      weight: 0.07 * k,
    }));
}
