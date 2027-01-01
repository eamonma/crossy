// Where everything is at a moment, as plain data in the order it is painted. It is told the time and has no clock,
// no randomness and no page, so a browser, a server and a phone paint the same.
import type {
  PropShape,
  Show,
  StageEvent,
  StagePlace,
} from "@crossy/protocol/stage";
import { castOf } from "./cast";
import type { Actor } from "./cast";
import {
  BLACK,
  GLOW,
  groundOf,
  IN_THE_DARK,
  inkOn,
  lightnessOf,
  OWN_PAPER,
} from "./ink";
import type { Ground, Ink } from "./ink";
import { AFTER_S, BACK_S } from "./limits";
import { clamp, EASE, farOn, valueAt } from "./tracks";
import type { Leg } from "./tracks";

/** In squares and degrees: where a thing's middle is, or a prop's own 0 0, and how it is turned and grown there. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
  readonly size: number;
}
export const FACES = [
  "serif",
  "tall",
  "typed",
  "heavy",
  "italic",
  "plain",
] as const;
export type Face = (typeof FACES)[number];
/** A scrap of a magazine behind a letter. Its corners are from the letter's middle. */
export interface Scrap {
  readonly color: string;
  readonly face: Face;
  readonly corners: readonly StagePlace[];
}
export interface Eyes {
  /** How high they are, and how wide. */
  readonly open: number;
  readonly wide: number;
  /** Which way, as a step of 1, or none. */
  readonly look: StagePlace;
}
interface Standing {
  /** Which square of the grid, row by row, or which prop. */
  readonly n: number;
  readonly at: Pose;
  readonly see: number;
}
export interface PaintedLetter extends Standing {
  readonly what: "letter";
  readonly letter: string;
  readonly ink: Ink;
  readonly paper: Scrap | null;
}
export interface PaintedSquare extends Standing {
  readonly what: "square";
  /** Null is the app's own black. */
  readonly color: string | null;
  /** How round its corners are. */
  readonly round: number;
  readonly eyes: Eyes | null;
}
export interface PaintedProp extends Standing {
  readonly what: "prop";
  readonly shapes: readonly PropShape[];
}
export interface PaintedDark {
  readonly what: "dark";
  readonly see: number;
  readonly torch: {
    readonly x: number;
    readonly y: number;
    readonly wide: number;
  } | null;
}
export type Painted = PaintedLetter | PaintedSquare | PaintedProp | PaintedDark;
export interface Scene {
  /** How far the whole board has gone, and its turn and size about its middle. */
  readonly board: Pose;
  /** The letters' squares whose paper has a color. */
  readonly cells: readonly { readonly n: number; readonly color: string }[];
  /** The first lies lowest. */
  readonly painted: readonly Painted[];
}

export interface Stage {
  at(ms: number): Scene;
  /** The names in the show that are nobody's on this board. */
  readonly nobody: readonly string[];
}

type Track = "x" | "y" | "turn" | "size" | "see" | "glow" | "eyes" | "paper";
interface Swing {
  readonly about: StagePlace;
  readonly legs: Leg[];
}
/** What a show does to one actor. */
interface Part {
  readonly actor: Actor;
  readonly legs: Partial<Record<Track, Leg[]>>;
  readonly swings: Map<string, Swing>;
  readonly shakes: { at: number; for: number; by: number }[];
  readonly colors: { at: number; color: string }[];
  readonly looks: { at: number; to: StagePlace | Part }[];
  /** When it first leaves its place, its turn or its size. */
  leaves: number;
}
/** One as it is at a moment, before it is known how it is painted. */
interface There {
  readonly part: Part;
  readonly pose: Pose;
  readonly see: number;
  readonly glow: number;
  readonly eyes: number;
  readonly paper: number;
  readonly color: string | null;
  readonly moved: boolean;
}

const PAPERS = [
  ["#f6efdc", "#1b1a18"],
  ["#d8352a", "#fff7e8"],
  ["#1d2a4d", "#f8e7b8"],
  ["#f4c02e", "#1b1a18"],
  ["#cfe0dd", "#122a2c"],
  ["#f0a8b8", "#391019"],
] as const;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;
function scrapOf(n: number): Scrap {
  const off = (k: number): number =>
    (((73 * n + 41 * k) % 17) / 17 - 0.5) * 0.16;
  return {
    color: PAPERS[(5 * n) % 6]![0],
    face: FACES[(7 * n) % 6]!,
    corners: CORNERS.map(([x, y], i) => [
      0.46 * x + off(2 * i + 1),
      0.46 * y + off(2 * i + 2),
    ]),
  };
}

const GLOWS = 0.05;
const EYES_SHOW = 0.03;
/** What is this near to its place has not left it. */
const NEAR = { place: 0.02, size: 0.02, turn: 0.5 } as const;
const NOTHING = 0.001;
/** From a letter's middle to where it is asked what it lies on, for its size. */
const REACHES = 0.2;

const byTime = (a: { at: number }, b: { at: number }): number => a.at - b.at;

/** A show on a board, made ready once and asked for as many moments as anybody wants. */
export function openStage(show: Show, rows: readonly string[]): Stage {
  const cast = castOf(rows, show);
  const parts = new Map<Actor, Part>(
    cast.all.map((actor) => [
      actor,
      {
        actor,
        legs: {},
        swings: new Map(),
        shakes: [],
        colors: [],
        looks: [],
        leaves: Infinity,
      },
    ]),
  );
  const nobody = new Set<string>();
  const named = (name: string): readonly Part[] => {
    const who = cast.named(name).map((actor) => parts.get(actor)!);
    if (who.length === 0) nobody.add(name);
    return who;
  };
  const room = { dark: [], x: [], y: [], wide: [] } as Record<
    "dark" | "x" | "y" | "wide",
    Leg[]
  >;

  const light = (event: StageEvent): void => {
    const { at, for: takes, ease = "glide", dark, torch } = event;
    if (dark !== undefined)
      room.dark.push({ at, for: takes, ease: "glide", to: dark });
    if (torch === undefined) return;
    const [x, y, wide] = torch;
    // One that is off opens where it is wanted.
    const goes = (room.wide.at(-1)?.to ?? 0) > 0 ? takes : 0;
    room.x.push({ at, for: goes, ease, to: x + 0.5 });
    room.y.push({ at, for: goes, ease, to: y + 0.5 });
    room.wide.push({
      at,
      for: Math.min(0.3, takes),
      ease: "glide",
      to: wide,
    });
  };
  const act = (event: StageEvent): void => {
    const who = (event.who ?? []).flatMap(named);
    const { for: takes, ease = "glide", each = 0, to, by, hop } = event;
    const pivot =
      typeof event.pivot === "string" ? named(event.pivot)[0] : event.pivot;
    const look =
      typeof event.look === "string" ? named(event.look)[0] : event.look;
    who.forEach((part, i) => {
      const { home, middle } = part.actor;
      const at = event.at + i * each;
      const leave = (when: number): void => {
        part.leaves = Math.min(part.leaves, when);
      };
      const go = (track: Track, leg: Pick<Leg, "to" | "add" | "hop">): void => {
        (part.legs[track] ??= []).push({ at, for: takes, ease, ...leg });
        if (track === "x" || track === "turn" || track === "size") leave(at);
      };
      const jump = hop === undefined ? {} : { hop };
      if (to !== undefined) {
        const along = event.row === undefined ? 0 : i * event.row;
        go("x", { to: to[0] + along + middle - home[0] });
        go("y", { to: to[1] + middle - home[1], ...jump });
      }
      if (by !== undefined) {
        go("x", { add: by[0] });
        go("y", { add: by[1], ...(to === undefined && jump) });
      }
      if (hop !== undefined && to === undefined && by === undefined) {
        go("x", { add: 0 });
        go("y", { add: 0, hop });
      }
      for (const track of [
        "turn",
        "size",
        "see",
        "glow",
        "eyes",
        "paper",
      ] as const)
        if (event[track] !== undefined) go(track, { to: event[track] });
      if (event.shake !== undefined)
        part.shakes.push({ at, for: takes, by: event.shake });
      if (event.color !== undefined)
        part.colors.push({ at, color: event.color });
      if (look !== undefined)
        part.looks.push({
          at,
          to:
            "actor" in look ? look : ([look[0] + 0.5, look[1] + 0.5] as const),
        });
      if (event.swing !== undefined) {
        const about =
          pivot === undefined
            ? who[0]!.actor.home
            : "actor" in pivot
              ? pivot.actor.home
              : ([pivot[0] + middle, pivot[1] + middle] as const);
        const key = about.join();
        if (!part.swings.has(key)) part.swings.set(key, { about, legs: [] });
        // All of them as one, so none is later than another.
        part.swings
          .get(key)!
          .legs.push({ at: event.at, for: takes, ease, to: event.swing });
        leave(event.at);
      }
    });
  };
  for (const event of show.events) {
    light(event);
    act(event);
  }
  for (const part of parts.values()) {
    for (const legs of Object.values(part.legs)) legs.sort(byTime);
    for (const { legs } of part.swings.values()) legs.sort(byTime);
    part.colors.sort(byTime);
    part.looks.sort(byTime);
  }

  const { home } = show;
  const thereAt = (part: Part, time: number): There => {
    const t = Math.min(time, home);
    // Every letter is back in its place at the end, whatever the show says.
    const back = 1 - EASE.glide(clamp((time - home) / BACK_S));
    const { actor, legs } = part;
    const from = (track: Track, rest: number): number =>
      rest + (valueAt(legs[track], t, rest) - rest) * back;
    let x = actor.home[0] + from("x", 0);
    let y = actor.home[1] + from("y", 0);
    let turn = from("turn", 0);
    const size = Math.max(0, from("size", 1));
    for (const { about, legs } of part.swings.values()) {
      const by = valueAt(legs, t, 0) * back;
      if (by === 0) continue;
      const a = (by * Math.PI) / 180;
      const [dx, dy] = [x - about[0], y - about[1]];
      x = about[0] + dx * Math.cos(a) - dy * Math.sin(a);
      y = about[1] + dx * Math.sin(a) + dy * Math.cos(a);
      turn += by;
    }
    const moved =
      Math.hypot(x - actor.home[0], y - actor.home[1]) > NEAR.place ||
      Math.abs(size - 1) > NEAR.size ||
      Math.abs(turn) > NEAR.turn;
    for (const shake of part.shakes) {
      if (time <= shake.at || time >= shake.at + shake.for) continue;
      const by = shake.by * (1 - farOn(shake, time)) * back;
      x += by * Math.sin(71 * time + actor.number);
      y += by * Math.cos(57 * time + 2 * actor.number);
    }
    const glow = from("glow", 0);
    return {
      part,
      pose: { x, y, turn, size },
      see: clamp(from("see", actor.kind === "prop" ? 0 : 1)),
      glow,
      eyes: from("eyes", 0),
      paper: from("paper", 0),
      color:
        back > 0.5
          ? (part.colors.filter(({ at }) => at <= t).at(-1)?.color ??
            (actor.kind === "letter" && glow > GLOWS ? GLOW : null))
          : null,
      moved,
    };
  };

  const darkAt = (time: number): PaintedDark | null => {
    const t = Math.min(time, home);
    const see = valueAt(room.dark, t, 0) * (1 - clamp((time - home) / 0.6));
    if (see < NOTHING) return null;
    const wide = valueAt(room.wide, t, 0);
    return {
      what: "dark",
      see,
      torch:
        wide < NOTHING
          ? null
          : { x: valueAt(room.x, t, 0), y: valueAt(room.y, t, 0), wide },
    };
  };

  const eyesOf = ({ part, pose, eyes }: There, time: number): Eyes | null => {
    if (eyes <= EYES_SHOW) return null;
    const to = part.looks.filter(({ at }) => at <= Math.min(time, home)).at(-1);
    let look: StagePlace = [0, 0];
    if (to !== undefined) {
      const at =
        "actor" in to.to
          ? thereAt(to.to, time).pose
          : { x: to.to[0], y: to.to[1] };
      const [dx, dy] = [at.x - pose.x, at.y - pose.y];
      const far = Math.hypot(dx, dy);
      if (far > NOTHING) look = [dx / far, dy / far];
    }
    const turned = (0.31 * time + 0.17 * part.actor.number) % 1;
    const blinks = Math.abs(turned - 0.5) < 0.016;
    return {
      open: eyes * (blinks ? 0.1 : 1),
      wide: Math.max(1, eyes),
      look,
    };
  };

  return {
    nobody: [...nobody],
    at(ms) {
      const time = Math.max(0, ms / 1000);
      const all = [...parts.values()].map((part) => thereAt(part, time));
      const dark = darkAt(time);

      /** What each square of the grid has on it, where that is not the app's own paper. */
      const ground = new Map<number, Ground>();
      const cells: { n: number; color: string }[] = [];
      for (const { part, color, moved, see } of all) {
        const { kind, n } = part.actor;
        if (kind === "cell" && color !== null) {
          cells.push({ n, color });
          ground.set(n, groundOf(lightnessOf(color)));
        }
        if (kind === "square" && !moved && see >= 0.5)
          ground.set(n, groundOf(color === null ? BLACK : lightnessOf(color)));
      }
      const groundAt = (x: number, y: number): Ground => {
        const [c, r] = [Math.floor(x), Math.floor(y)];
        return (
          (c >= 0 && c < cast.cols ? ground.get(r * cast.cols + c) : null) ??
          OWN_PAPER
        );
      };
      const inkOf = ({ pose: { x, y, size }, glow, color }: There): Ink => {
        const torch = dark?.torch ?? null;
        const isLit =
          torch !== null &&
          Math.hypot(x - torch.x, y - torch.y) <= 0.85 * torch.wide;
        if (glow > GLOWS && dark !== null && dark.see >= 0.5 && !isLit)
          return inkOn(IN_THE_DARK, [IN_THE_DARK], color);
        const far = REACHES * size;
        const reaches = [-far, far].flatMap((dx) =>
          [-far, far].map((dy) => groundAt(x + dx, y + dy)),
        );
        return inkOn(groundAt(x, y), reaches, color);
      };

      const painted = (one: There): Painted => {
        const { part, pose: at, see, color, moved } = one;
        const { kind, n, number, letter } = part.actor;
        if (kind === "prop")
          return { what: kind, n, at, see, shapes: show.props[n]!.shapes };
        if (kind === "square")
          return {
            what: kind,
            n,
            at,
            see,
            color,
            round: 0.2 * clamp(Math.max(one.eyes, moved ? 0.6 : 0)),
            eyes: eyesOf(one, time),
          };
        const paper = one.paper > 0.5 ? scrapOf(number) : null;
        const printed = PAPERS[(5 * number) % 6]![1];
        return {
          what: "letter",
          n,
          at,
          see,
          letter,
          ink: paper !== null ? { day: printed, night: printed } : inkOf(one),
          paper,
        };
      };
      const seen = all.filter(
        ({ part, see, pose }) =>
          part.actor.kind !== "cell" &&
          part.actor.kind !== "board" &&
          see > NOTHING &&
          pose.size > NOTHING,
      );
      const isAbove = ({ glow, eyes, paper }: There): boolean =>
        glow > GLOWS || eyes > GLOWS || paper > 0.5;
      const level = (above: boolean): readonly Painted[] =>
        seen
          .filter((one) => isAbove(one) === above)
          .map((one) => ({
            one,
            since: one.moved ? one.part.leaves : -1,
          }))
          // The order among equals is the cast's.
          .sort((a, b) => a.since - b.since)
          .map(({ one }) => painted(one));
      const { pose } = all.at(-1)!;
      return {
        board: pose,
        cells,
        painted: [
          ...level(false),
          ...(dark === null ? [] : [dark]),
          ...level(true),
        ],
      };
    },
  };
}

/** One moment of a show. For more than one, `openStage` once. */
export const sceneAt = (
  show: Show,
  rows: readonly string[],
  ms: number,
): Scene => openStage(show, rows).at(ms);

/** The whole of it, in ms. From then on the board is the finished board. */
export const lengthOf = ({ home }: Show): number =>
  Math.round((home + AFTER_S) * 1000);
/** The one moment that stands for the whole, held still for whoever asks for less motion. */
export const stillOf = ({ still }: Show): number => Math.round(still * 1000);
