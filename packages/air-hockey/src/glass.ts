// The crew's glass as a puck, and the mallets that hit it. A step finds where the two meet on the way and goes on from
// there, so nothing passes through anything however fast.
import { NUMBERS } from "./numbers";
import { Rink, reach } from "./rink";
import type { Side } from "./rink";
import { dot, long, minus, plus, times, within, xy } from "./xy";
import type { XY } from "./xy";

const { rink: R, glass: G, mallet: M } = NUMBERS;

/** What was met, by how fast. */
export interface Knocks {
  wall: number;
  /** Which wall: -1 the left one, 1 the right one, 0 an end. */
  side: number;
  post: number;
  mallet: number;
}
export const noKnocks = (): Knocks => ({
  wall: 0,
  side: 0,
  post: 0,
  mallet: 0,
});

export class Mallet {
  /** Where it was before this step. */
  was: XY;
  speed: XY = xy(0, 0);
  constructor(public at: XY) {
    this.was = at;
  }
  /** To exactly here in one step. A finger's speed is uneven, so what it gives the glass is evened out. */
  move(to: XY, dt: number): void {
    [this.was, this.at] = [this.at, to];
    const now = times(minus(this.at, this.was), 1 / dt);
    this.speed = plus(
      this.speed,
      minus(now, this.speed),
      1 - Math.exp(-dt / M.evens),
    );
    const fast = long(this.speed);
    if (fast > M.fastest) this.speed = times(this.speed, M.fastest / fast);
  }
}

export class Glass {
  /** The end whose goal it has gone into. */
  goal: Side | null = null;
  constructor(
    public at: XY,
    public speed: XY = xy(0, 0),
  ) {}

  step(mallets: readonly Mallet[], dt: number, knocks: Knocks): void {
    if (this.goal) return;
    const fast = long(this.speed);
    if (fast > 0) {
      const slower = fast * Math.exp(-G.drag * dt) - G.grip * Rink.pace * dt;
      this.speed = times(this.speed, Math.max(0, slower) / fast);
    }
    const from = this.at;
    let to = plus(from, this.speed, dt);
    for (const mallet of mallets) {
      const hit = meet(mallet, from, to);
      if (!hit) continue;
      const into = dot(minus(this.speed, mallet.speed), hit.way);
      if (into < 0) {
        this.speed = plus(this.speed, hit.way, -(1 + G.mallet) * into);
        knocks.mallet = Math.max(knocks.mallet, -into);
        const [now, most] = [long(this.speed), G.fastest * Rink.pace];
        if (now > most) this.speed = times(this.speed, most / now);
      }
      // On from where they met with what is left of the step, and never left inside the mallet.
      const met = plus(from, minus(to, from), hit.along);
      to = plus(met, this.speed, dt * (1 - hit.along));
      const off = minus(to, mallet.at);
      const far = long(off);
      if (far < reach)
        to = plus(
          mallet.at,
          far < 1e-6 ? hit.way : times(off, 1 / far),
          reach + 0.01,
        );
    }
    this.at = to;
    this.meetWalls(knocks);
    for (const mallet of mallets) this.slipOut(mallet);
  }

  private meetWalls(knocks: Knocks): void {
    if (Rink.isOpen(this.at)) {
      if (this.at.y < Rink.top - R.goes) this.goal = "far";
      else if (this.at.y > Rink.bottom + R.goes) this.goal = "near";
      if (this.goal) return;
      for (const post of Rink.posts) {
        const off = minus(this.at, post);
        const [far, room] = [long(off), G.radius + R.post];
        if (far >= room || far <= 1e-6) continue;
        const way = times(off, 1 / far);
        this.at = plus(post, way, room);
        const into = dot(this.speed, way);
        if (into >= 0) continue;
        this.speed = plus(this.speed, way, -(1 + G.wall) * into);
        knocks.post = Math.max(knocks.post, -into);
      }
      return;
    }
    // In a corner it may meet two.
    for (let k = 0; k < 2; k++) {
      const { out, way } = Rink.wall(this.at);
      const over = out + G.radius;
      if (over <= 0) return;
      this.at = plus(this.at, way, -over);
      const into = dot(this.speed, way);
      if (into <= 0) continue;
      this.speed = plus(this.speed, way, -(1 + G.wall) * into);
      if (into > knocks.wall) {
        knocks.wall = into;
        knocks.side = Math.abs(way.x) > 0.5 ? Math.sign(way.x) : 0;
      }
    }
  }

  /** Pressed between a mallet and the wall it slips out along the wall, to whichever side is nearer. */
  private slipOut(mallet: Mallet): void {
    const off = minus(this.at, mallet.at);
    if (long(off) >= reach - 0.02 || this.goal) return;
    const from = Math.atan2(off.y, off.x);
    for (let i = 1; i <= 90; i++) {
      for (const side of [-1, 1]) {
        const a = from + (side * i * Math.PI) / 90;
        const to = plus(mallet.at, xy(Math.cos(a), Math.sin(a)), reach + 0.01);
        if (Rink.wall(to).out + G.radius > 0.05) continue;
        const way = minus(to, this.at);
        const fast = within(
          long(this.speed) * G.slips.share,
          G.slips.least,
          G.slips.most,
        );
        this.speed = times(way, fast / Math.max(long(way), 1e-9));
        this.at = to;
        return;
      }
    }
  }
}

/** How far along the step they meet, and which way that pushes the glass. */
function meet(
  mallet: Mallet,
  from: XY,
  to: XY,
): { readonly along: number; readonly way: XY } | null {
  const a = minus(from, mallet.was);
  const b = minus(minus(to, from), minus(mallet.at, mallet.was));
  const c = dot(a, a) - reach * reach;
  let along = -1;
  if (c <= 0) along = 0;
  else {
    const [aa, bb] = [dot(b, b), dot(a, b)];
    const d = bb * bb - aa * c;
    if (aa > 0 && bb < 0 && d >= 0) along = (-bb - Math.sqrt(d)) / aa;
    if (along > 1) return null;
  }
  if (along < 0) return null;
  const n = plus(a, b, along);
  return { along, way: times(n, 1 / Math.max(long(n), 1e-9)) };
}
