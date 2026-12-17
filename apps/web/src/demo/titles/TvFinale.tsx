// Prototype only (`?demo=titles`). The party TV's finale, in Finale.tsx's place (ENDGAME-SURFACE.md
// 2.8 rule 20): from the last square, through the finish's bloom and Front row in gold, a dimmed
// hold, the room's titles, and the rest. The TV's own frame (tv.css: the board in the middle, the
// words either side, the strip under it), the screening's grammar (lights down, one line under
// the board) and its finished board. Three directions:
//
//   curtain   Curtain call. The board dims and the credits roll up over it, every title the same
//             size; the room title is the closing card; then one line names everyone in the room.
//   cards     Place cards. The board stays up; the room title captions it; each card lands beside
//             the squares that earned it, tied to them by a line, and stays.
//   bow       Take a bow. One person at a time: the squares their title is about lit on the board,
//             their name and title on the right, their face lit in the strip. Then everyone together under the
//             room title.
//
// Every line stands its reading time (credits.ts, the replay's rule on the TV's numbers), one at
// a time, and nothing is cut short. Reduce Motion has a still for every motion: the roll is pages
// cut in place, fades are cuts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { formatDuration } from "../../ui/gameTime";
import { identityColor } from "../../ui/identityRoster";
import { Logo } from "../../ui/primitives";
import { FrontRow } from "../../party/tv/FrontRow";
import { boardBox } from "../../party/tv/layout";
import { BLOOM_HOLD_MS, BLOOM_UP_MS, tvBloom } from "../../party/tv/phase";
import { PeopleStrip } from "../../party/tv/PeopleStrip";
import type { Glow, StripMember } from "../../party/tv/strip";
import "../../party/tv/tv.css";
import {
  finaleCards,
  HOLD_BEFORE,
  pages,
  rollSpeed,
  timeline,
} from "./credits";
import type { Direction, FinaleCard } from "./credits";
import { centreOf, FinaleBoard, PLAIN } from "./FinaleBoard";
import type { Lighting, Outline } from "./FinaleBoard";
import type { TitlesRoom } from "./rooms";
import { sayCard, standOf } from "./said";
import type { Said } from "./said";
import { sideOf, stack } from "./wings";
import "./titles.css";

/** The last square lands this long after the finale's clock starts, in seconds. */
export const LAND = 0.8;
/** The bloom starts to lift: the finish has had its moment, and the lights go down. */
export const FINALE = LAND + (BLOOM_UP_MS + BLOOM_HOLD_MS) / 1000;
/** The first title, after the dimmed hold. */
export const FIRST = FINALE + HOLD_BEFORE;
/** Between one card's stand and the next one's arrival: its fade out. */
export const GAP = 0.4;
/** Reduce Motion's still roll: cards a page. */
const PER_PAGE = 3;

export interface FinalePlan {
  readonly cards: readonly FinaleCard[];
  readonly said: readonly Said[];
  readonly stands: readonly number[];
  /** Each card's stand, for the directions that stage one card at a time. */
  readonly spans: readonly { start: number; end: number }[];
  /** When the finale is at rest. */
  readonly restAt: number;
}

/** The finale's plan for the one-at-a-time directions, and the closing cards of the roll. */
export function planFor(room: TitlesRoom, direction: Direction): FinalePlan {
  const members = room.members.map((m) => m.userId);
  const cards = finaleCards(direction, room.titles, members, room.arrivals);
  const nameOf = (id: string): string =>
    room.members.find((m) => m.userId === id)?.name ?? id;
  const said = cards.map((c) => sayCard(c, nameOf));
  const stands = said.map(standOf);
  const spans = timeline(stands, GAP, FIRST);
  const last = spans[spans.length - 1];
  return {
    cards,
    said,
    stands,
    spans,
    restAt: last === undefined ? FIRST : last.end + GAP,
  };
}

/** The finale's clock in seconds: running from mount (or a replay), or held at `at`. */
export function useFinaleClock(at: number | null, epoch: number): number {
  const [t, setT] = useState(at ?? 0);
  useEffect(() => {
    if (at !== null) {
      setT(at);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (): void => {
      setT((performance.now() - start) / 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [at, epoch]);
  return t;
}

/** One TV unit in px (tv.css `--u`). */
function useTvUnit(): number {
  const read = (): number =>
    Math.min(window.innerWidth / 120, window.innerHeight / 67.5);
  const [unit, setUnit] = useState(read);
  useEffect(() => {
    const onResize = (): void => setUnit(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return unit;
}

const same = (a: readonly number[] | null, b: readonly number[]): boolean =>
  a !== null &&
  a.length === b.length &&
  a.every((x, i) => Math.abs(x - (b[i] ?? 0)) < 0.5);

const at = (spans: FinalePlan["spans"], t: number): number =>
  spans.findIndex((s) => t >= s.start && t < s.end + GAP);

export function TvFinale({
  room,
  direction,
  reduced,
  t,
}: {
  room: TitlesRoom;
  direction: Direction;
  reduced: boolean;
  /** Seconds since the finale's clock started. */
  t: number;
}) {
  const unit = useTvUnit();
  const plan = useMemo(() => planFor(room, direction), [room, direction]);
  const { puzzle } = room;
  const box = boardBox(puzzle.cols, puzzle.rows);

  const colorById = useMemo(
    () => new Map(room.members.map((m) => [m.userId, m.color])),
    [room],
  );
  const colorOf = useMemo(
    () =>
      (userId: string | null): string => {
        const wire = userId === null ? undefined : colorById.get(userId);
        return wire === undefined
          ? "var(--tv-subtle)"
          : identityColor(wire, true);
      },
    [colorById],
  );
  const onNight = useMemo(
    () => (wire: string) => identityColor(wire, true),
    [],
  );

  // The board one square short until the last one lands.
  const landed = t >= LAND;
  const letters = useMemo(() => {
    if (landed) return room.letters;
    const m = new Map(room.letters);
    m.delete(room.lastCell);
    return m;
  }, [room, landed]);
  const writers = useMemo(() => {
    if (landed) return room.writers;
    const m = new Map(room.writers);
    m.delete(room.lastCell);
    return m;
  }, [room, landed]);

  const bloom = tvBloom(landed ? LAND * 1000 : null, t * 1000, reduced);
  const gold = landed && (reduced || t >= LAND + BLOOM_UP_MS / 1000);
  const solo = room.members.length === 1;

  const stage =
    direction === "curtain" ? (
      <Curtain
        room={room}
        plan={plan}
        t={t}
        reduced={reduced}
        unit={unit}
        boxH={box.h}
        colorOf={colorOf}
      />
    ) : direction === "cards" ? (
      <Cards
        room={room}
        plan={plan}
        t={t}
        unit={unit}
        box={box}
        colorOf={colorOf}
      />
    ) : null;

  const state = stateFor(direction, plan, t, room, colorOf);
  const strip: StripMember[] = room.members.map((m) => ({
    userId: m.userId,
    name: m.name,
    initial: m.initial,
    color: m.color,
    avatarUrl: null,
    glow: state.glow(m.userId),
  }));

  return (
    <div
      className="tv tvp"
      data-theme="dark"
      data-phase={t < FINALE ? "finish" : "finale"}
      data-dir={direction}
      data-step-back={
        direction === "curtain" ? undefined : state.stepBack || undefined
      }
      data-at-rest={(direction !== "curtain" && t >= plan.restAt) || undefined}
      data-reduced={reduced || undefined}
      style={
        direction === "curtain"
          ? undefined
          : ({ "--tv-dim": state.dim } as CSSProperties)
      }
    >
      <div className="tv-stage">
        <div
          className="tv-side tv-left"
          style={
            {
              height: `calc(var(--u) * ${box.h})`,
              "--tv-column": box.h,
            } as CSSProperties
          }
        >
          {state.frontRow ? (
            <div className="tv-head tvp-dimmable">
              {landed && <FrontRow light={gold ? "gold" : "cool"} enter />}
              <h1 className="tv-title">{room.name}</h1>
            </div>
          ) : (
            <div className="tv-head-row">
              <span className="tv-mark">
                <Logo size={unit * 3.4} withName={false} />
              </span>
              <h1 className="tv-title" data-size="small">
                {room.name}
              </h1>
            </div>
          )}
          <span />
        </div>

        <div
          className="tvp-boardcell"
          style={{
            width: `calc(var(--u) * ${box.w})`,
            height: `calc(var(--u) * ${box.h})`,
          }}
        >
          <div
            className="tv-board"
            style={{
              width: `calc(var(--u) * ${box.w})`,
              height: `calc(var(--u) * ${box.h})`,
            }}
          >
            <FinaleBoard
              puzzle={puzzle}
              letters={letters}
              writers={writers}
              colorOf={colorOf}
              bloom={bloom}
              lighting={state.lighting}
              reduced={reduced}
            />
          </div>
          {stage}
        </div>

        <div
          className="tv-side tv-right"
          style={{ height: `calc(var(--u) * ${box.h})` }}
        >
          {state.right ?? (
            <div
              className="tv-solved-block tvp-dimmable"
              data-gone={state.solvedGone || undefined}
            >
              {landed && (
                <>
                  <div className="tv-solved">
                    {Copy.completion.solved({
                      company: solo ? "solo" : "together",
                    })}
                  </div>
                  <div className="tv-clock" data-size="large">
                    {formatDuration(room.finishSeconds)}
                  </div>
                </>
              )}
            </div>
          )}
          <span />
        </div>

        {state.under !== null ? (
          state.under
        ) : (
          <div className="tvp-dimmable tvp-strip">
            <PeopleStrip members={strip} extra={0} colorOf={onNight} />
          </div>
        )}
      </div>
    </div>
  );
}

interface StageState {
  dim: number;
  stepBack: boolean;
  frontRow: boolean;
  solvedGone: boolean;
  lighting: Lighting;
  glow: (userId: string) => Glow;
  right: ReactNode | null;
  under: ReactNode | null;
}

/** What the frame around the stage shows at `t`, for each direction. */
function stateFor(
  direction: Direction,
  plan: FinalePlan,
  t: number,
  room: TitlesRoom,
  colorOf: (userId: string | null) => string,
): StageState {
  const base: StageState = {
    dim: 1,
    stepBack: false,
    frontRow: true,
    solvedGone: false,
    lighting: PLAIN,
    glow: () => "rest",
    right: null,
    under: null,
  };
  if (t < FINALE) return base;
  const i = at(plan.spans, t);
  const resting = t >= plan.restAt;

  if (direction === "curtain") {
    // The roll, its closing cards and its lights are timed in Curtain (CurtainLights).
    return base;
  }

  if (direction === "cards") {
    const roomCard = plan.cards.findIndex((c) => c.kind === "room");
    const company = plan.cards.findIndex((c) => c.kind === "company");
    const captionUp = roomCard !== -1 && t >= plan.spans[roomCard]!.start;
    const companyUp = company !== -1 && t >= plan.spans[company]!.start;
    const outlines: Outline[] = [];
    plan.cards.forEach((card, k) => {
      if (card.cells.length === 0 || card.kind === "room") return;
      if (t < plan.spans[k]!.start) return;
      outlines.push({
        cells: card.cells,
        color: colorOf(card.userIds[0] ?? null),
        strong: k === i && !resting,
      });
    });
    const current = i === -1 || resting ? undefined : plan.cards[i];
    const lit =
      current !== undefined && current.cells.length > 0
        ? new Set(current.cells)
        : null;
    const said = roomCard === -1 ? null : plan.said[roomCard]!;
    return {
      ...base,
      dim: t < FIRST ? 0.8 : 1,
      frontRow: false,
      solvedGone: true,
      lighting: {
        lit,
        veil: lit === null ? 0 : 0.42,
        wash: 0,
        outlines,
      },
      glow: (u) =>
        current !== undefined && current.userIds.includes(u) ? "on" : "rest",
      under:
        captionUp || companyUp ? (
          <div className="tvp-caption" data-enter>
            {captionUp && said !== null && (
              <p className="tvp-caption-name">
                {said.name}
                <span className="tvp-caption-detail"> {said.detail}</span>
              </p>
            )}
            {companyUp && (
              <Names
                room={room}
                userIds={plan.cards[company]!.userIds}
                className="tvp-caption-names"
              />
            )}
          </div>
        ) : null,
    };
  }

  // Take a bow.
  const n = plan.cards.length;
  const k = resting ? n - 1 : i;
  if (k === -1)
    return {
      ...base,
      lighting: { lit: new Set(), veil: 0.55, wash: 0, outlines: [] },
      glow: () => "idle",
    };
  const card = plan.cards[k]!;
  const said = plan.said[k]!;
  if (card.kind === "together") {
    return {
      ...base,
      lighting: { lit: null, veil: 0, wash: 0.3, outlines: [] },
      glow: () => "on",
      right: (
        <BowPanel
          key={k}
          room={room}
          card={card}
          said={said}
          colorOf={colorOf}
          together
        />
      ),
    };
  }
  // The squares the title is about, never all of a person's: one person's share of the board
  // after another's would compare them (ENDGAME-SURFACE 2.8 rule 19).
  const own = new Set(card.cells);
  return {
    ...base,
    lighting: {
      lit: own,
      veil: 0.72,
      wash: 0.34,
      outlines:
        card.cells.length > 0 && card.kind === "credit"
          ? [
              {
                cells: card.cells,
                color: colorOf(card.userIds[0] ?? null),
                strong: true,
              },
            ]
          : [],
    },
    glow: (u) => (card.userIds.includes(u) ? "on" : "idle"),
    right: (
      <BowPanel key={k} room={room} card={card} said={said} colorOf={colorOf} />
    ),
  };
}

/** Names in their colours, joined by a quiet dot. */
function Names({
  room,
  userIds,
  className,
}: {
  room: TitlesRoom;
  userIds: readonly string[];
  className: string;
}) {
  return (
    <span className={className}>
      {userIds.map((u, i) => {
        const m = room.members.find((x) => x.userId === u);
        return (
          <span key={u}>
            {i > 0 && <span className="tvp-sep"> · </span>}
            <span
              className="tvp-who"
              style={
                {
                  "--who": identityColor(m?.color ?? "", true),
                } as CSSProperties
              }
            >
              {m?.name ?? u}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** The card's words, as every direction sets them: who, the title large, the fact small. */
function CardWords({
  room,
  card,
  said,
}: {
  room: TitlesRoom;
  card: FinaleCard;
  said: Said;
}) {
  return (
    <>
      {said.lead !== null && <span className="tvp-lead">{said.lead}</span>}
      {card.kind !== "room" && (
        <Names room={room} userIds={card.userIds} className="tvp-names" />
      )}
      {said.name !== null && <span className="tvp-name">{said.name}</span>}
      {said.detail !== null && (
        <span className="tvp-detail">{said.detail}</span>
      )}
    </>
  );
}

// ---- Curtain call --------------------------------------------------------------------------

function Curtain({
  room,
  plan,
  t,
  reduced,
  unit,
  boxH,
  colorOf,
}: {
  room: TitlesRoom;
  plan: FinalePlan;
  t: number;
  reduced: boolean;
  unit: number;
  boxH: number;
  colorOf: (userId: string | null) => string;
}) {
  void colorOf;
  const rolled = plan.cards
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind !== "room" && c.kind !== "company");
  const closing = plan.cards
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind === "room" || c.kind === "company");

  // The roll is timed from its cards' measured heights: every card in full view at least its
  // reading time (credits.ts rollSpeed).
  const list = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<number[] | null>(null);
  // Measured every render and kept only when it changed, so a late font settles it.
  useLayoutEffect(() => {
    const el = list.current;
    if (el === null) return;
    const hs = [...el.querySelectorAll<HTMLElement>("[data-roll]")].map(
      (n) => n.offsetHeight,
    );
    const next = [...hs, el.offsetHeight];
    setHeights((was) => (same(was, next) ? was : next));
  });

  const windowPx = boxH * unit;
  const fadePx = 4 * unit;
  const total = heights?.[heights.length - 1] ?? 0;
  const items = rolled.map(({ i }, k) => ({
    height: heights?.[k] ?? 0,
    read: plan.stands[i] ?? 0,
  }));
  const speed = rollSpeed(windowPx - 2 * fadePx, items);

  // Reduce Motion: pages cut in place, each held for the reading of every card on it.
  const still = pages(
    rolled.map(({ i }) => plan.stands[i] ?? 0),
    PER_PAGE,
  );
  let rollEnd: number;
  let page = -1;
  if (reduced) {
    let s = FIRST;
    still.forEach((p, k) => {
      if (t >= s && t < s + p.hold) page = k;
      s += p.hold + GAP;
    });
    rollEnd = s;
  } else {
    rollEnd = FIRST + (total + windowPx) / speed + GAP;
  }
  const closingSpans = timeline(
    closing.map(({ i }) => plan.stands[i] ?? 0),
    GAP,
    rollEnd,
  );
  const restAt = (closingSpans[closingSpans.length - 1]?.end ?? rollEnd) + GAP;
  const resting = t >= restAt;
  const closingAt = closingSpans.findIndex(
    (s) => t >= s.start && t < s.end + GAP,
  );

  const y = reduced ? 0 : windowPx - Math.max(0, t - FIRST) * speed;
  const rolling = t >= FIRST && t < rollEnd;
  const roomTitle = closing.find(({ c }) => c.kind === "room");

  return (
    <>
      <div
        className="tvp-roll"
        data-on={(t >= FINALE && !resting) || undefined}
        data-reduced={reduced || undefined}
        aria-live="polite"
      >
        <div
          ref={list}
          className="tvp-roll-list"
          data-shown={(rolling && !reduced) || undefined}
          style={{ transform: `translateY(${y}px)` }}
        >
          {rolled.map(({ c, i }, k) => {
            const p = still.findIndex(
              (pg) => k >= pg.first && k < pg.first + pg.count,
            );
            return (
              <div
                key={i}
                data-roll
                className="tvp-credit"
                data-kind={c.kind}
                data-page-on={(reduced && p === page) || undefined}
                data-page-off={(reduced && p !== page) || undefined}
              >
                <CardWords room={room} card={c} said={plan.said[i]!} />
              </div>
            );
          })}
        </div>
        {closing.map(({ c, i }, k) => (
          <div
            key={i}
            className="tvp-closing"
            data-kind={c.kind}
            data-on={(closingAt === k && !resting) || undefined}
          >
            <CardWords room={room} card={c} said={plan.said[i]!} />
          </div>
        ))}
      </div>
      {resting && roomTitle !== undefined && (
        <p className="tvp-rest-line" data-reduced={reduced || undefined}>
          {plan.said[roomTitle.i]!.name}
        </p>
      )}
      <CurtainLights t={t} restAt={restAt} />
    </>
  );
}

/** The roll's lights: down from the finale to its rest, up at rest. Set on the frame. */
function CurtainLights({ t, restAt }: { t: number; restAt: number }) {
  useEffect(() => {
    const tv = document.querySelector<HTMLElement>(".tvp");
    if (tv === null) return;
    const down = t >= FINALE && t < restAt;
    tv.style.setProperty("--tv-dim", down ? "0.22" : "1");
    tv.toggleAttribute("data-step-back", down);
    tv.toggleAttribute("data-rest", t >= restAt);
  }, [t, restAt]);
  return null;
}

// ---- Place cards ---------------------------------------------------------------------------

/** A wing's width, and its distance from the board, in TV units. */
const WING = 26;
const WING_GAP = 3.5;
/** The left wing starts under the flat mark and the room's name. */
const LEFT_TOP = 7;

function Cards({
  room,
  plan,
  t,
  unit,
  box,
  colorOf,
}: {
  room: TitlesRoom;
  plan: FinalePlan;
  t: number;
  unit: number;
  box: { w: number; h: number };
  colorOf: (userId: string | null) => string;
}) {
  const { cols, rows } = room.puzzle;
  const placed = plan.cards
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind !== "room" && c.kind !== "company");
  const centres = placed.map(({ c }) => centreOf(c.cells, cols, rows));
  const sides = sideOf(
    placed.map(({ c }, k) =>
      c.cells.length === 0 ? 0.6 : (centres[k]?.x ?? 0.5),
    ),
    4,
  );

  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const [heights, setHeights] = useState<number[] | null>(null);
  useLayoutEffect(() => {
    const next = refs.current.map((el) => (el?.offsetHeight ?? 0) / unit);
    setHeights((was) => (same(was, next) ? was : next));
  });

  const tops = new Array<number>(placed.length).fill(0);
  for (const side of ["left", "right"] as const) {
    const idx = placed.map((_, k) => k).filter((k) => sides[k] === side);
    const ts = stack(
      idx.map((k) => ({
        anchor:
          placed[k]!.c.cells.length === 0
            ? box.h
            : (centres[k]?.y ?? 0.5) * box.h,
        height: heights?.[k] ?? 8,
      })),
      side === "left" ? LEFT_TOP : 0,
      box.h,
      1.4,
    );
    idx.forEach((k, j) => (tops[k] = ts[j] ?? 0));
  }
  const current = at(plan.spans, t);
  const resting = t >= plan.restAt;

  return (
    <>
      <svg
        className="tvp-leaders"
        viewBox={`${-(WING + WING_GAP)} 0 ${box.w + 2 * (WING + WING_GAP)} ${box.h}`}
        style={{
          left: `calc(var(--u) * ${-(WING + WING_GAP)})`,
          width: `calc(var(--u) * ${box.w + 2 * (WING + WING_GAP)})`,
        }}
        aria-hidden
      >
        {placed.map(({ c, i }, k) => {
          if (c.cells.length === 0 || t < plan.spans[i]!.start) return null;
          const left = sides[k] === "left";
          const near = nearest(c.cells, cols, rows, left, box);
          const y0 = tops[k]! + (heights?.[k] ?? 8) / 2;
          const x0 = left ? -WING_GAP + 0.6 : box.w + WING_GAP - 0.6;
          return (
            <g
              key={i}
              className="tvp-leader"
              data-now={(current === i && !resting) || undefined}
              style={
                { "--who": colorOf(c.userIds[0] ?? null) } as CSSProperties
              }
            >
              <path
                d={`M${x0} ${y0} C ${(x0 + near.x) / 2} ${y0}, ${(x0 + near.x) / 2} ${near.y}, ${near.x} ${near.y}`}
              />
              <circle cx={near.x} cy={near.y} r={0.45} />
            </g>
          );
        })}
      </svg>
      {placed.map(({ c, i }, k) => {
        const left = sides[k] === "left";
        const shown = t >= plan.spans[i]!.start;
        return (
          <div
            key={i}
            ref={(el) => {
              refs.current[k] = el;
            }}
            className="tvp-card"
            data-kind={c.kind}
            data-side={sides[k]}
            data-shown={shown || undefined}
            data-now={(current === i && !resting) || undefined}
            style={
              {
                top: `calc(var(--u) * ${tops[k]})`,
                [left ? "right" : "left"]:
                  `calc(var(--u) * ${box.w + WING_GAP})`,
                width: `calc(var(--u) * ${WING})`,
                "--who": colorOf(c.userIds[0] ?? null),
              } as CSSProperties
            }
          >
            <CardWords room={room} card={c} said={plan.said[i]!} />
          </div>
        );
      })}
    </>
  );
}

/** Where a leader meets a card's squares: the middle of the outer side of the square nearest the
 * card's wing, in TV units. */
function nearest(
  cells: readonly number[],
  cols: number,
  rows: number,
  left: boolean,
  box: { w: number; h: number },
): { x: number; y: number } {
  const cw = box.w / cols;
  const ch = box.h / rows;
  let best = cells[0] ?? 0;
  for (const c of cells) {
    const a = c % cols;
    const b = best % cols;
    if (left ? a < b : a > b) best = c;
  }
  const col = best % cols;
  const row = Math.floor(best / cols);
  return { x: (left ? col : col + 1) * cw, y: (row + 0.5) * ch };
}

// ---- Take a bow ----------------------------------------------------------------------------

function BowPanel({
  room,
  card,
  said,
  colorOf,
  together = false,
}: {
  room: TitlesRoom;
  card: FinaleCard;
  said: Said;
  colorOf: (userId: string | null) => string;
  together?: boolean;
}) {
  const people = card.userIds
    .map((u) => room.members.find((m) => m.userId === u))
    .filter((m) => m !== undefined);
  return (
    <div
      className="tvp-bow"
      data-kind={card.kind}
      data-together={together || undefined}
      aria-live="polite"
    >
      <span className="tvp-faces">
        {people.map((m) => (
          <span
            key={m.userId}
            className="tvp-face"
            style={{ "--who": colorOf(m.userId) } as CSSProperties}
          >
            {m.initial}
          </span>
        ))}
      </span>
      {!together && (
        <Names room={room} userIds={card.userIds} className="tvp-names" />
      )}
      {together && said.name === null ? (
        <span className="tvp-name">
          {Copy.completion.solved({
            company: room.members.length > 1 ? "together" : "solo",
          })}
        </span>
      ) : (
        said.name !== null && <span className="tvp-name">{said.name}</span>
      )}
      {said.detail !== null && (
        <span className="tvp-detail">{said.detail}</span>
      )}
      {together && (
        <Names room={room} userIds={card.userIds} className="tvp-names" />
      )}
    </div>
  );
}
