// Prototype only (`?demo=reveal`). A scene as one picture: every screen in it, side by side, on the
// scene's one clock, drawn on a 1920 by 1080 wall that scales to the window. The TV and every
// staging screen draw the node's stage; a phone in a room with a TV stays quiet (ENDGAME-SURFACE.md
// 2.8 rule 17) but for its owner's buzz in the beat and their colour at their name.
import type { CSSProperties, ReactNode } from "react";
import { identityColor } from "../../ui/identityRoster";
import { impactOf } from "./arrive";
import type { Arrival } from "./arrive";
import type { TitlesRoom } from "../titles/rooms";
import { Board } from "./Board";
import { DROP_BUDGET, tilesOf } from "./glaze";
import type { Tiles } from "./glaze";
import { linesOf, paintOf, travel } from "./moment";
import type { Porcelain, StageCtx } from "./moment";
import { TREE } from "./nodes";
import { between } from "./paint";
import { At, PlaceCards, restBox, restContours } from "./parts";
import type { Frame, Scene, Screen } from "./scenes";
import { cuesOf } from "./sequence";
import type { Sequence } from "./sequence";
import { STAGES } from "./stages";

/** Prototype strings, not in the catalog. */
export const PROTO = {
  onTv: "The titles are on the TV",
  buzz: "Buzz",
  haptic: "stands in for a haptic",
  pocket: "Their phone buzzes in a pocket",
  next: "Next",
  inRoom: "in the room",
  remote: "remote",
  alone: "later, alone",
  solo: "alone",
  rise: "Gilt cue: swell, rising into the name",
  land: "Gilt cue: bell_c6 over bell_c5, the name lands",
  close: "Gilt cue: bell_g4 then bell_c5, the closing line",
  impact: "Cue point: the title lands (no Gilt sound for it yet)",
  click: "Gilt cue: tile, the glazed squares drop back flush",
} as const;

interface Slot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

const RATIO = { tv: 9 / 16, laptop: 10 / 16, phone: 19.5 / 9 } as const;

/** Where each scene's screens sit on the wall, in px. */
function slotsFor(scene: Scene): Slot[] {
  const ids = scene.screens.map((s) => s.id);
  const phones = scene.screens
    .filter((s) => s.form === "phone")
    .map((s) => s.id);
  const laptops = scene.screens
    .filter((s) => s.form === "laptop")
    .map((s) => s.id);
  switch (scene.key) {
    case "tv":
      return [
        { id: "tv", x: 40, y: 64, w: 1330 },
        ...phones.map((id, i) => ({
          id,
          x: 1440 + (i % 2) * 230,
          y: 64 + Math.floor(i / 2) * 340,
          w: 136,
        })),
      ];
    case "remote": {
      const out: Slot[] = [];
      laptops.forEach((id, i) =>
        out.push({ id, x: 150 + i * 860, y: 64, w: 760 }),
      );
      const pw = 176;
      const gap = 120;
      const x0 = (1920 - (phones.length * pw + (phones.length - 1) * gap)) / 2;
      phones.forEach((id, i) =>
        out.push({ id, x: x0 + i * (pw + gap), y: 652, w: pw }),
      );
      return out;
    }
    case "tv-remote":
      return [
        { id: "tv", x: 40, y: 64, w: 1110 },
        ...laptops.map((id) => ({ id, x: 1200, y: 64, w: 680 })),
        ...phones.map((id, i) => ({ id, x: 1200 + i * 180, y: 610, w: 140 })),
      ];
    case "no-tv": {
      const pw = 330;
      const gap =
        (1920 - 80 - phones.length * pw) / Math.max(1, phones.length - 1);
      return phones.map((id, i) => ({
        id,
        x: 40 + i * (pw + gap),
        y: 90,
        w: pw,
      }));
    }
    case "later":
    case "solo":
      return [
        ...laptops.map((id) => ({ id, x: 60, y: 110, w: 1240 })),
        ...phones.map((id) => ({ id, x: 1440, y: 90, w: 360 })),
      ];
  }
  return ids.map((id, i) => ({ id, x: 40 + i * 300, y: 64, w: 280 }));
}

export function Wall({
  nodeId,
  scene,
  room,
  seq,
  frame,
  reduced,
  faces,
  porcelain = "render",
  roomLabel,
  onNext,
  annotate,
}: {
  nodeId: string;
  scene: Scene;
  room: TitlesRoom;
  seq: Sequence;
  frame: Frame;
  reduced: boolean;
  faces: boolean;
  porcelain?: Porcelain;
  roomLabel: string;
  onNext: () => void;
  annotate: boolean;
}) {
  const node = TREE.resolve(nodeId);
  const Stage = STAGES[node.look.stage];
  const colorById = new Map(room.members.map((m) => [m.userId, m.color]));
  const colorOf = (id: string | null): string => {
    const wire = id === null ? undefined : colorById.get(id);
    return wire === undefined ? "var(--rv-subtle)" : identityColor(wire, true);
  };
  const nameOf = (id: string): string =>
    room.members.find((m) => m.userId === id)?.name ?? id;
  const slots = slotsFor(scene);

  return (
    <div className="rv-wall">
      {annotate && (
        <div className="rv-wall-head">
          <span className="rv-wall-node">
            {node.id} {node.name}
          </span>
          <span>{scene.label}</span>
          <span className="rv-wall-room">{roomLabel}</span>
          <span className="rv-wall-clock">{frame.t.toFixed(1)} s</span>
        </div>
      )}
      {slots.map((slot) => {
        const screen = scene.screens.find((s) => s.id === slot.id)!;
        const view = frame.views[screen.id]!;
        const ctx: StageCtx = {
          room,
          seq,
          pos: view.pos,
          t: frame.t,
          form: screen.form,
          reduced,
          mine: view.mine,
          self: screen.owner,
          faces,
          tiles: node.look.tiles,
          porcelain,
          colorOf,
          nameOf,
        };
        const h = slot.w * RATIO[screen.form];
        return (
          <Device
            key={screen.id}
            slot={slot}
            h={h}
            screen={screen}
            buzz={view.buzz}
            reduced={reduced}
            label={labelOf(screen, nameOf, scene)}
            pocketBuzz={screen.form === "laptop" && view.buzz}
          >
            {screen.role === "quiet" ? (
              <QuietPhone ctx={ctx} />
            ) : (
              <Stage ctx={ctx} arrival={node.look.arrival} />
            )}
            {screen.form === "phone" && view.buzz && (
              <Buzz reduced={reduced} t={frame.t} />
            )}
            {screen.form === "phone" &&
              view.pos.phase !== "rest" &&
              view.pos.phase !== "lead" && (
                <button type="button" className="rv-next" onClick={onNext}>
                  {PROTO.next}
                </button>
              )}
          </Device>
        );
      })}
      {annotate && (
        <CueMark
          seq={seq}
          t={frame.t}
          arrival={node.look.arrival}
          tiles={node.look.tiles}
        />
      )}
    </div>
  );
}

function labelOf(
  screen: Screen,
  nameOf: (id: string) => string,
  scene: Scene,
): string {
  if (screen.form === "tv") return "TV";
  const who = nameOf(screen.owner ?? "");
  const form = screen.form === "phone" ? "phone" : "laptop";
  const where =
    scene.key === "solo"
      ? PROTO.solo
      : screen.where === "room"
        ? PROTO.inRoom
        : screen.where === "remote"
          ? PROTO.remote
          : PROTO.alone;
  return `${who}'s ${form}, ${where}`;
}

function Device({
  slot,
  h,
  screen,
  buzz,
  reduced,
  label,
  pocketBuzz,
  children,
}: {
  slot: Slot;
  h: number;
  screen: Screen;
  buzz: boolean;
  reduced: boolean;
  label: string;
  pocketBuzz: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="rv-device"
      data-form={screen.form}
      data-buzz={(buzz && screen.form === "phone" && !reduced) || undefined}
      style={{ left: slot.x, top: slot.y, width: slot.w }}
    >
      <div className="rv-bezel">
        <div
          className="rv-screen"
          data-form={screen.form}
          style={{ height: h }}
        >
          {children}
        </div>
      </div>
      {screen.form === "laptop" && <div className="rv-laptop-base" />}
      <div className="rv-device-label">
        {label}
        {pocketBuzz && (
          <span className="rv-pocket">
            <BuzzGlyph /> {PROTO.pocket} ({PROTO.haptic})
          </span>
        )}
      </div>
    </div>
  );
}

function BuzzGlyph() {
  return (
    <svg className="rv-buzz-glyph" viewBox="0 0 24 24" aria-hidden>
      <rect x="8" y="4" width="8" height="16" rx="2" />
      <path d="M5 8v8M2.5 10v4M19 8v8M21.5 10v4" />
    </svg>
  );
}

/** The private buzz, shown: a marker on the phone, standing in for a haptic. */
function Buzz({ reduced, t }: { reduced: boolean; t: number }) {
  const pulse = reduced ? 1 : 0.75 + 0.25 * Math.abs(Math.sin(t * 22));
  return (
    <div className="rv-buzz" style={{ opacity: pulse }}>
      <BuzzGlyph />
      <span className="rv-buzz-word">{PROTO.buzz}</span>
      <span className="rv-buzz-note">{PROTO.haptic}</span>
    </div>
  );
}

const QUIET = {
  veil: 0.45,
  lit: 0,
  color: null,
  tint: 0,
  gold: 0,
  letter: true,
};

/** A phone in a room with a TV: the board, the bar and a one-line strip, quiet while the TV
 * stages; its owner's colour at their name; Place cards at rest. */
function QuietPhone({ ctx }: { ctx: StageCtx }) {
  const { toRest } = travel(ctx);
  const lines = linesOf(ctx);
  const quiet = { x: 3, y: 12, w: 34 };
  const box =
    ctx.pos.phase === "rest" ? between(quiet, restBox(ctx), toRest) : quiet;
  const card = ctx.pos.card;
  const self = ctx.self ?? "";
  // The phone's board does not stage the reveal: it rests dim while the TV plays.
  const paint =
    ctx.pos.phase === "card" || ctx.pos.phase === "gap"
      ? () => QUIET
      : paintOf(ctx, 0.45);
  return (
    <div className="rv-stage rv-quiet" data-form="phone">
      {ctx.mine && (
        <div
          className="rv-mine rv-mine-quiet"
          style={
            { "--who": ctx.colorOf(self), opacity: lines.name } as CSSProperties
          }
        />
      )}
      {ctx.pos.phase !== "rest" && (
        <div className="rv-quiet-bar">
          <span className="rv-quiet-lamp" />
          {PROTO.onTv}
        </div>
      )}
      <At x={box.x} y={box.y} w={box.w} h={box.w}>
        <Board
          puzzle={ctx.room.puzzle}
          letters={ctx.room.letters}
          paint={paint}
          contours={restContours(ctx)}
          numbers={false}
          tiles={
            ctx.tiles === "glaze" && ctx.pos.phase === "rest"
              ? tilesOf(ctx)
              : []
          }
          porcelain={ctx.porcelain ?? "render"}
        />
      </At>
      {ctx.mine && card !== null && (
        <At
          x={3}
          y={52}
          w={34}
          className="rv-col rv-quiet-mine"
          style={{ opacity: lines.name }}
        >
          <span className="rv-quiet-you" style={{ color: ctx.colorOf(self) }}>
            {ctx.nameOf(self)}
          </span>
          <span className="rv-quiet-title">{card.title}</span>
        </At>
      )}
      <PlaceCards ctx={ctx} />
    </div>
  );
}

/** Where the sound is, marked on the wall. Gilt's own sounds carry the rise and the landing, but
 * a boundary rule keeps party/sound inside the party folder (party-sound-stays-in-party), so the
 * prototype names the cues instead of playing them. */
function CueMark({
  seq,
  t,
  arrival,
  tiles,
}: {
  seq: Sequence;
  t: number;
  arrival: Arrival;
  tiles: Tiles;
}) {
  const cues = cuesOf(seq);
  let label: string | null = null;
  // Round two's landings: the room should feel the title arrive, so its hit is marked too.
  if (arrival !== "none" && !seq.solo)
    for (const card of seq.cards) {
      const title = card.steps.find((s) => s.step === "title");
      if (card.kind !== "reveal" || title === undefined) continue;
      const hit = title.start + impactOf(arrival);
      if (t >= hit && t < hit + 0.6) label = PROTO.impact;
    }
  for (const c of cues) {
    if (c.cue === "rise" && t >= c.at && t < c.at + 0.95) label = PROTO.rise;
    if (c.cue === "land" && t >= c.at && t < c.at + 0.9)
      // Glaze: the bell lands the name, then Gilt's tile sound as the squares drop back flush.
      label =
        tiles === "glaze" && t >= c.at + DROP_BUDGET / 2
          ? PROTO.click
          : PROTO.land;
    if (c.cue === "close" && t >= c.at && t < c.at + 1.2) label = PROTO.close;
  }
  return (
    <div className="rv-cue" data-on={label !== null || undefined}>
      <span className="rv-cue-lamp" />
      {label ?? "Gilt"}
    </div>
  );
}
