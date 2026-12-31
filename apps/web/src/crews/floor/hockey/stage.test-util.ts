// The whole floor with nothing to draw it: the real stage, its pointers and its time, and what it would have had painted.
// A spec that uses this mocks the painter, the sound and the baker (floor.test.ts).
import { vi } from "vitest";
import type { CrewTile } from "@crossy/protocol";
import { insetsFor } from "../insets";
import type { FloorChair, Look } from "../look";
import { Stage } from "../stage";
import { laid } from "../floor.test-util";
import type { Read, Written } from "./keeps";
import type { Score } from "./match";
import { painted } from "./painted.test-util";
import type { HockeySeen } from "./rinkside";

const KINDS = ["closer", "sprinter", "can-opener", "ice-breaker"];

export interface Told {
  seen: HockeySeen | null;
  found: number;
  kept: (Written | null)[];
  ended: { score: Score; kind: string | null }[];
  /** The months that had the light, null for none, and how often one was seen for the first time. */
  months: (number | null)[];
  monthsSeen: number;
}

export function makeFloor({
  w = 1440,
  h = 900,
  count = 12,
  still = false,
  isOn = true,
  isOut = false,
  animals = 4,
  full = true,
  read = null as Read | null,
  /** Nobody has seen a month here. */
  isNew = false,
} = {}) {
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const told: Told = {
    ...{ seen: null, found: 0, kept: [], ended: [] },
    ...{ months: [], monthsSeen: 0 },
  };
  const host = document.createElement("div");
  const plate = document.createElement("div");
  plate.append(document.createElement("div"));
  document.body.append(host);
  const none = (): void => undefined;
  const stage = new Stage(
    host,
    plate,
    {
      ...{ look: none, near: none, sound: none, pressing: none },
      ...{ playing: none, open: none, rim: none, lost: none },
      back: () => ({}) as never,
      month: (month) => void told.months.push(month),
      monthSeen: () => void (told.monthsSeen += 1),
      hockey: (seen) => (told.seen = seen),
      found: () => void (told.found += 1),
      stopped: () => read,
      keep: (stopped) => void told.kept.push(stopped),
      ended: (score, kind) => void told.ended.push({ score, kind }),
    },
    { sound: false, still, full, teaches: false, isNew },
  );
  // Steps are the test's.
  Object.assign(stage, { wake: () => stage["world"].wake() });
  stage.dress({ dark: false } as Look);
  const crew = laid(count);
  const tiles = crew.tiles.map((one): CrewTile => {
    const at = (one.number - 1) / 2;
    return Number.isInteger(at) && at < animals
      ? { ...one, lead: { kind: KINDS[at]!, by: [], cell: 24 } }
      : one;
  });
  const chairs = [0, 1, 2, 3].map((k): FloorChair => ({
    ...{ slot: k, turn: Math.PI / 2 + (k * Math.PI) / 2 },
    ...{ up: true, asked: false },
  }));
  stage.setTable(chairs);
  stage.resize({ w, h, inset: insetsFor(w, true) });
  stage.lay(crew.stones!, tiles);
  stage.setHockey(isOn, isOut);

  const step = (dt = 1 / 120): boolean => {
    now += dt * 1000;
    return stage.advance(dt);
  };
  const run = (
    seconds: number,
    each: () => void = none,
    dt = 1 / 120,
  ): void => {
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      step(dt);
      each();
    }
  };
  /** Until nothing moves. Whether that came. */
  const rests = (seconds = 20): boolean => {
    for (let t = 0; t < seconds; t += 1 / 120) if (!step()) return true;
    return false;
  };
  const canvas = host.querySelector("canvas")!;
  canvas.setPointerCapture = none;
  const fire = (
    type: string,
    x: number,
    y: number,
    how: { id?: number; kind?: string } = {},
  ): void => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, "timeStamp", { value: now });
    Object.assign(e, {
      ...{ clientX: x, clientY: y, button: 0, buttons: 0 },
      ...{ pointerId: how.id ?? 1, pointerType: how.kind ?? "mouse" },
    });
    canvas.dispatchEvent(e);
  };
  const see = (at: readonly [number, number, number]) => stage["eye"].see(at);
  const hockey = stage.hockey;
  const mallet = (side: "near" | "far") => {
    const m = hockey.play.poseOf(side);
    if (m === null) return null;
    const at = see([m.x, -m.y, m.z]);
    return { x: at.x, y: at.y, r: m.size * at.s };
  };
  const glass = () => {
    const { at, k } = painted.scene!.gem.pose;
    const p = see(at);
    return { x: p.x, y: p.y, r: k * p.s };
  };
  /** The glass is taken and let go while it is going, so fast in pixels a second. */
  const flick = (angle: number, speed: number, kind = "mouse"): void => {
    const from = glass();
    const [dx, dy] = [Math.cos(angle) * speed, Math.sin(angle) * speed];
    fire("pointerdown", from.x, from.y - 4, { kind });
    for (let i = 1; i <= 8; i += 1) {
      step(1 / 60);
      const t = i / 60;
      fire("pointermove", from.x + dx * t, from.y - 4 + dy * t, { kind });
    }
    fire("pointerup", from.x + (dx * 8) / 60, from.y - 4 + (dy * 8) / 60, {
      kind,
    });
  };
  rests();
  return {
    ...{ stage, told, step, run, rests, fire, mallet, glass, flick, see },
    ...{ hockey, chairs, canvas, host },
    world: stage["world"],
    view: stage["view"],
    crystal: stage["crystal"],
    /** Let time go by with nothing drawn. */
    waits: (seconds: number) => void (now += seconds * 1000),
    wakesAt: () => {
      const at = hockey.play.door.wakesAt;
      return at === null ? null : at - now / 1000;
    },
    close: () => {
      stage.dispose();
      host.remove();
    },
  };
}
export type TestFloor = ReturnType<typeof makeFloor>;
