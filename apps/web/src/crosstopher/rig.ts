// Crosstopher's eyes, as numbers. His body, glaze, grid and light are renders from his own Blender
// scene (docs/design/logo/app-icon/crosstopher/scene.py); his eyes are drawn on the page from the
// same fields the scene cuts them with (`eye_fields`): a round bone inlay clipped by an upper and a
// lower lid, the pupil his own ink, one bone catchlight. Because they are numbers and not pictures,
// everything between the scene's expressions exists too: a gaze that follows a real point, blinks,
// lids that ease from one face to the next.
//
// Pure: no DOM, no clock, no randomness of its own (EyeRig takes `random`). Units are the scene's
// body units, on his face plane: x to our right, z up, the eye's centre at the origin. camera.ts
// places an eye on the page; draw.ts paints it.

export { gazeToward } from "./gaze";

export type Side = "L" | "R";

/** scene.py's EXPR, every entry. `L` is his right eye, on our left. */
const EXPR = {
  watching: {},
  curious: { both: { look: 55, look_amt: 0.85, pupil_r: 0.7 } },
  surprised: {
    both: { eye_h: 1.12, pupil_r: 0.42, look_amt: 0.0, hl_r: 0.34, r_k: 1.08 },
  },
  delighted: { both: { kind: "arc" } },
  wink: { L: { kind: "arc" }, both: { look: 0, look_amt: 0.5 } },
  sleepy: {
    both: { lid: 0.46, look: -70, look_amt: 0.6, pupil_r: 0.6, hl: 0 },
  },
  asleep: { both: { kind: "sleep" } },
  "side-eye": {
    both: { lid: 0.3, lid_lo: 0.16, look: 0, look_amt: 1.0, hl: 0 },
  },
  thinking: { both: { look: 125, look_amt: 0.95 } },
  worried: {
    both: { lid: 0.2, lid_tilt: -22, look: -80, look_amt: 0.45, pupil_r: 0.6 },
  },
  focused: {
    both: {
      lid: 0.2,
      lid_tilt: 16,
      lid_lo: 0.1,
      look: -90,
      look_amt: 0.35,
      pupil_r: 0.6,
    },
  },
  starstruck: { both: { pupil_r: 0.8, look_amt: 0.0, hl_r: 0.36, hl2: 1 } },
  smug: { both: { lid_lo: 0.4, look: 0, look_amt: 0.55, pupil_r: 0.66 } },
  shy: { both: { look: -140, look_amt: 0.9, pupil_r: 0.7, r_k: 0.92 } },
  "eye-roll": { both: { look: 90, look_amt: 1.0, lid: 0.12, hl: 0 } },
  waking: {
    L: { kind: "sleep" },
    R: { lid: 0.34, look: -10, look_amt: 0.7, pupil_r: 0.66 },
  },
  peek: { L: { kind: "sleep" }, R: { look: 0, look_amt: 0.8, pupil_r: 0.72 } },
  away: { both: { look: 180, look_amt: 0.9, pupil_r: 0.72 } },
  "away-down": {
    both: { look: -155, look_amt: 0.9, pupil_r: 0.7, lid: 0.12 },
  },
} as const satisfies Record<
  string,
  { both?: Partial<EyeKnobs>; L?: Partial<EyeKnobs>; R?: Partial<EyeKnobs> }
>;

export type ExprName = keyof typeof EXPR;
export const EXPRESSIONS = Object.keys(EXPR) as readonly ExprName[];

export function isExpression(name: string): name is ExprName {
  return Object.prototype.hasOwnProperty.call(EXPR, name);
}

/**
 * How far a real target may pull the gaze in each expression (1 = he looks where he is told,
 * 0 = the expression owns the eyes). Not in the scene: the scene has no target.
 */
const FOLLOW: Record<ExprName, number> = {
  watching: 1,
  curious: 0.6,
  surprised: 0.45,
  delighted: 0,
  wink: 0.5,
  sleepy: 0.25,
  asleep: 0,
  "side-eye": 0.7,
  thinking: 0,
  worried: 0.7,
  focused: 0.85,
  starstruck: 0.3,
  smug: 0.6,
  shy: 0,
  "eye-roll": 0,
  waking: 0.5,
  peek: 0.8,
  away: 0,
  "away-down": 0,
};

interface EyeKnobs {
  look: number;
  look_amt: number;
  pupil_r: number;
  hl_r: number;
  eye_h: number;
  r_k: number;
  lid: number;
  lid_lo: number;
  lid_tilt: number;
  hl: number;
  hl2: number;
  kind: "open" | "arc" | "sleep";
}

/**
 * The shipped icon's eyes (render.sh `common`) over scene.py's defaults, in body units. His half
 * width is 0.66. `eye_x`, `eye_z` and `eye_gap` place the eyes on his face (camera.ts).
 */
export const EYES = {
  eye_r: 0.22,
  eye_gap: 0.54,
  eye_x: 0.1,
  eye_z: 0.16,
} as const;

const BASE: EyeKnobs = {
  look: 5,
  look_amt: 0.8,
  pupil_r: 0.74,
  hl_r: 0.3,
  eye_h: 1,
  r_k: 1,
  lid: 0,
  lid_lo: 0,
  lid_tilt: 0,
  hl: 1,
  hl2: 0,
  kind: "open",
};

/** One eye, as the numbers that ease from frame to frame. */
export interface EyeState {
  /** Gaze, -1..1 each: x to our right, z up. The pupil travels gx * (hw - pupil). */
  gx: number;
  gz: number;
  /** Pupil radius, as a share of the eye's. */
  pr: number;
  /** Eye height, as a share of its width. */
  eh: number;
  /** Eye size, as a share of the shipped eye. */
  rk: number;
  /** Upper and lower lid, each the share of the eye's height it covers from its side. */
  lid: number;
  lo: number;
  /** Upper lid tilt, degrees; positive tilts both lids down toward the middle. */
  tilt: number;
  /** Catchlight, and the second (starstruck) catchlight, 0..1. */
  hl: number;
  hl2: number;
  hlr: number;
  /** 1 when the expression closes this eye. */
  shut: number;
  /** The closed eye's curve: 1 a smiling arc, -1 a hanging (sleeping) arc, 0 a line. */
  bend: number;
}

const KEYS: readonly (keyof EyeState)[] = [
  "gx",
  "gz",
  "pr",
  "eh",
  "rk",
  "lid",
  "lo",
  "tilt",
  "hl",
  "hl2",
  "hlr",
  "shut",
  "bend",
];
const GAZE: ReadonlySet<keyof EyeState> = new Set(["gx", "gz"]);

const rad = (d: number): number => (d * Math.PI) / 180;
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The eye an expression asks for, at rest. */
export function eyeTarget(name: ExprName, side: Side): EyeState {
  const e: {
    both?: Partial<EyeKnobs>;
    L?: Partial<EyeKnobs>;
    R?: Partial<EyeKnobs>;
  } = EXPR[name];
  const q: EyeKnobs = { ...BASE, ...e.both, ...e[side] };
  return {
    gx: Math.cos(rad(q.look)) * q.look_amt,
    gz: Math.sin(rad(q.look)) * q.look_amt,
    pr: q.pupil_r,
    eh: q.eye_h,
    rk: q.r_k,
    lid: q.lid,
    lo: q.lid_lo,
    tilt: q.lid_tilt,
    hl: q.hl,
    hl2: q.hl2,
    hlr: q.hl_r,
    shut: q.kind === "open" ? 0 : 1,
    bend: q.kind === "arc" ? 1 : q.kind === "sleep" ? -1 : 0,
  };
}

export function followOf(name: ExprName): number {
  return FOLLOW[name];
}

/**
 * The eye an expression asks for while he looks toward `gaze` (a gaze vector, or null for the
 * expression's own): the expression's gaze pulled toward the target by its FOLLOW. A shut eye keeps
 * its own. No fixation drift; EyeRig adds that.
 */
export function aimedTarget(
  name: ExprName,
  side: Side,
  gaze: readonly [number, number] | null,
): EyeState {
  const t = eyeTarget(name, side);
  if (!t.shut && gaze) {
    const follow = FOLLOW[name];
    t.gx = lerp(t.gx, gaze[0], follow);
    t.gz = lerp(t.gz, gaze[1], follow);
  }
  return t;
}

export interface Catchlight {
  x: number;
  z: number;
  r: number;
  alpha: number;
}

/** The closed eye: a bone stroke along a circular arc (or a line), its ends at ±halfWidth. */
export interface ClosedStroke {
  /** 0 while the eye is open enough to draw the inlay; 1 once it is shut. */
  alpha: number;
  /** The stroke's radius: half its inked thickness. */
  stroke: number;
  halfWidth: number;
  /** Height of the stroke's two ends. */
  zEnd: number;
  /** How far the middle rises above the ends (negative hangs below). */
  sag: number;
  /** The arc's circle, or null for a straight line. `half` is the half angle, radians. */
  circle: { cz: number; R: number; half: number } | null;
}

/** One eye, as drawn. */
export interface EyeShape {
  /** The eye's radius, width half-extent and height half-extent. */
  r: number;
  hw: number;
  hh: number;
  /** The upper lid's edge is z = zTop + x * slope (the enamel shows below it); the lower lid's is
   * z = zBot (the enamel shows above it). */
  zTop: number;
  zBot: number;
  slope: number;
  /** The share of the eye's height between the lids. */
  aperture: number;
  /** Whether the enamel inlay draws at all. */
  inlay: boolean;
  pupil: { x: number; z: number; r: number };
  /** Always two: the catchlight and the starstruck second one, each with its own alpha. */
  catchlights: [Catchlight, Catchlight];
  closed: ClosedStroke;
}

/** Below this aperture the eye reads as a closed line, which fades in as the lids meet. */
const SLIT = 0.13;
/** Below this aperture the enamel is too thin to draw. */
const OPEN_MIN = 0.02;

/**
 * Where everything in one eye goes. `blink` (0..1) brings the lids together, mostly from above,
 * as does the expression closing the eye.
 */
export function eyeShape(s: EyeState, side: Side, blink: number): EyeShape {
  const sign = side === "L" ? -1 : 1;
  const r = EYES.eye_r * s.rk;
  const hw = r;
  const hh = r * s.eh;
  const shut = clamp(s.shut, 0, 1);
  const ap0 = Math.max(0, 1 - s.lid - s.lo);
  const closing = Math.max(clamp(blink, 0, 1), shut);
  const lid = s.lid + ap0 * closing * 0.8;
  const lo = s.lo + ap0 * closing * 0.2;
  const aperture = Math.max(0, 1 - lid - lo);
  const zTop = hh * (1 - 2 * lid);
  const zBot = -hh * (1 - 2 * lo);

  // The pupil, as eye_fields places it: held under the expression's own upper lid.
  const pr = r * s.pr;
  const px = s.gx * (hw - pr);
  const pz = Math.min(s.gz * (hh - pr), hh * (1 - 2 * s.lid) - pr * 0.55);
  const hr = pr * s.hlr;

  // The closed stroke: a line where the lids meet, bending into the scene's arc as the eye shuts.
  const bend = s.bend * smoothstep(0.55, 1, shut);
  const ab = Math.abs(bend);
  const smiling = bend >= 0;
  const ra = r * 0.82;
  const half = rad(smiling ? 62 : 58);
  const cz = smiling ? -0.45 * r : 0.35 * r;
  // A line's round caps carry it to 0.93 r, as wide as the eye it closes.
  const halfWidth = lerp(r * 0.81, ra * Math.sin(half), ab);
  const zEnd = lerp(
    (zTop + zBot) / 2,
    cz + (smiling ? 1 : -1) * ra * Math.cos(half),
    ab,
  );
  const sag = (smiling ? 1 : -1) * ra * (1 - Math.cos(half)) * ab;
  let circle: ClosedStroke["circle"] = null;
  if (Math.abs(sag) > 1e-9) {
    const R = (halfWidth * halfWidth + sag * sag) / (2 * Math.abs(sag));
    circle = {
      R,
      cz: zEnd + sag - Math.sign(sag) * R,
      half: Math.asin(Math.min(1, halfWidth / R)),
    };
  }

  return {
    r,
    hw,
    hh,
    zTop,
    zBot,
    slope: Math.tan(rad(s.tilt)) * sign,
    aperture,
    inlay: aperture > OPEN_MIN,
    pupil: { x: px, z: pz, r: pr },
    catchlights: [
      { x: px - pr * 0.38, z: pz + pr * 0.38, r: hr, alpha: s.hl },
      {
        x: px + pr * 0.36,
        z: pz - pr * 0.36,
        r: hr * 0.5,
        alpha: s.hl * s.hl2,
      },
    ],
    closed: {
      alpha: aperture < SLIT ? 1 - aperture / SLIT : 0,
      stroke: lerp(0.12, 0.2, ab) * r,
      halfWidth,
      zEnd,
      sag,
      circle,
    },
  };
}

/** `n + 1` points along a closed stroke, end to end, in body units: the path draw.ts inks. */
export function closedPoints(c: ClosedStroke, n = 20): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    if (c.circle === null) {
      out.push([-c.halfWidth + (2 * c.halfWidth * i) / n, c.zEnd]);
    } else {
      const { cz, R, half } = c.circle;
      const t = -half + (2 * half * i) / n;
      out.push([R * Math.sin(t), cz + Math.sign(c.sag) * R * Math.cos(t)]);
    }
  }
  return out;
}

/** A blink's timing, in ms: the lids close, hold, open. */
export const BLINK = { closeMs: 70, holdMs: 34, openMs: 130 } as const;

/** How shut a blink is `t` ms after it began: 0 before and after, 1 at its hold. */
export function blinkAt(t: number): number {
  const { closeMs, holdMs, openMs } = BLINK;
  if (t <= 0) return 0;
  if (t < closeMs) return smoothstep(0, 1, t / closeMs);
  if (t <= closeMs + holdMs) return 1;
  if (t < closeMs + holdMs + openMs)
    return 1 - smoothstep(0, 1, (t - closeMs - holdMs) / openMs);
  return 0;
}

export interface EyeTiming {
  /** Time constant of a gaze shift, ms: an eye covers ~95% of a jump in this. */
  saccadeMs: number;
  /** The same for the lids and every other shape. */
  lidsMs: number;
}

export const TIMING: EyeTiming = { saccadeMs: 90, lidsMs: 170 };

/**
 * Ease one eye toward a target over `dtMs`. Exponential approach, so it is continuous at any frame
 * rate and interruptible at any point. A shutting eye keeps its gaze, so it opens looking at what
 * it last saw. Reduce Motion: the target, at once.
 */
export function stepEye(
  cur: EyeState,
  target: EyeState,
  dtMs: number,
  timing: EyeTiming,
  reduce: boolean,
): EyeState {
  const t: EyeState =
    target.shut >= 1 ? { ...target, gx: cur.gx, gz: cur.gz } : target;
  if (reduce) return { ...t };
  const kG = 1 - Math.exp(-dtMs / (timing.saccadeMs / 3));
  const kL = 1 - Math.exp(-dtMs / (timing.lidsMs / 3));
  const next = { ...cur };
  for (const key of KEYS) {
    const k = GAZE.has(key) ? kG : kL;
    const v = cur[key] + (t[key] - cur[key]) * k;
    next[key] = Math.abs(t[key] - v) < 1e-4 ? t[key] : v;
  }
  return next;
}

export interface EyeRigOptions {
  expression?: ExprName;
  reduce?: boolean;
  /** Uniform 0..1. Injected so the rig stays deterministic under test. */
  random?: () => number;
  /** Seconds between blinks, on average; 0 never blinks on his own. */
  blinkEvery?: number;
}

/**
 * Both eyes over time: the expression, an optional gaze target, blinks on his own clock and tiny
 * shifts of fixation. Step it once a frame; read `shapes()` to draw.
 */
export class EyeRig {
  private expr: ExprName;
  private cur: Record<Side, EyeState>;
  private gaze: [number, number] | null = null;
  private blinkT = -1;
  private secondBlinkIn = -1;
  private nextBlink: number;
  private microT = 1;
  private micro: [number, number] = [0, 0];
  private readonly random: () => number;
  private readonly blinkEvery: number;
  reduce: boolean;
  timing: EyeTiming = TIMING;

  constructor(opts: EyeRigOptions = {}) {
    this.expr = opts.expression ?? "watching";
    this.reduce = opts.reduce ?? false;
    this.random = opts.random ?? Math.random;
    this.blinkEvery = opts.blinkEvery ?? 4.2;
    this.cur = { L: eyeTarget(this.expr, "L"), R: eyeTarget(this.expr, "R") };
    this.nextBlink = 1.5 + this.random() * 3;
  }

  get expression(): ExprName {
    return this.expr;
  }

  /** How shut the current blink is, 0..1. */
  get blinkAmount(): number {
    return this.blinkT < 0 ? 0 : blinkAt(this.blinkT);
  }

  /** Where he is looking now, as a gaze vector (his left eye, on our right). */
  get gazeNow(): [number, number] {
    return [this.cur.R.gx, this.cur.R.gz];
  }

  setExpression(name: ExprName): void {
    this.expr = name;
  }

  /** Look toward a gaze vector (each -1..1), or null to let the expression decide. A long jump
   * sometimes brings a blink with it, as eyes do. */
  look(g: readonly [number, number] | null): void {
    if (g === null) {
      this.gaze = null;
      return;
    }
    const from = this.gaze ?? this.gazeNow;
    if (
      Math.hypot(g[0] - from[0], g[1] - from[1]) > 0.9 &&
      this.random() < 0.55
    )
      this.blink();
    this.gaze = [clamp(g[0], -1, 1), clamp(g[1], -1, 1)];
  }

  blink(double = false): void {
    if (this.reduce || this.blinkT >= 0) return;
    this.blinkT = 0;
    this.secondBlinkIn = double ? 90 : -1;
  }

  /** Advance by `dt` seconds. True when anything drawn changed. */
  step(dt: number): boolean {
    const ms = dt * 1000;
    let moved = false;
    this.microT -= dt;
    if (this.microT <= 0) {
      this.microT = 0.9 + this.random() * 2.4;
      this.micro = this.reduce
        ? [0, 0]
        : [(this.random() - 0.5) * 0.07, (this.random() - 0.5) * 0.05];
    }
    if (this.reduce) this.micro = [0, 0];
    for (const side of ["L", "R"] as const) {
      const t = aimedTarget(this.expr, side, this.gaze);
      if (!t.shut) {
        t.gx += this.micro[0];
        t.gz += this.micro[1];
      }
      const before = this.cur[side];
      const next = stepEye(before, t, ms, this.timing, this.reduce);
      if (KEYS.some((k) => next[k] !== before[k])) moved = true;
      this.cur[side] = next;
    }
    if (this.reduce) {
      if (this.blinkT >= 0) moved = true;
      this.blinkT = -1;
      this.secondBlinkIn = -1;
      return moved;
    }
    if (this.blinkEvery > 0) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) {
        this.nextBlink = this.blinkEvery * (0.55 + this.random() * 0.9);
        this.blink(this.random() < 0.14);
      }
    }
    if (this.blinkT >= 0) {
      this.blinkT += ms;
      moved = true;
      if (this.blinkT >= BLINK.closeMs + BLINK.holdMs + BLINK.openMs)
        this.blinkT = -1;
    } else if (this.secondBlinkIn >= 0) {
      this.secondBlinkIn -= ms;
      if (this.secondBlinkIn < 0) this.blink();
    }
    return moved;
  }

  shapes(): Record<Side, EyeShape> {
    const b = this.blinkAmount;
    return {
      L: eyeShape(this.cur.L, "L", b),
      R: eyeShape(this.cur.R, "R", b),
    };
  }
}
