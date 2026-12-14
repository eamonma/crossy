// The eye rig against his own scene. The expected eyes are derived here, at test time, from the
// shipped Blender source: the EXPR table and the eye defaults in scene.py, the shipped eye knobs in
// render.sh, and eye_fields' arithmetic transcribed below. A change to the scene that the rig does
// not follow fails here, the way docs/design/logo/generate.py checks the flat mark for drift.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BLINK,
  EXPRESSIONS,
  EyeRig,
  blinkAt,
  eyeShape,
  eyeTarget,
  gazeToward,
  stepEye,
} from "./rig";
import type { EyeState, ExprName, Side } from "./rig";

const sceneDir = new URL(
  "../../../../docs/design/logo/app-icon/crosstopher/",
  import.meta.url,
);
const scenePy = readFileSync(
  fileURLToPath(new URL("scene.py", sceneDir)),
  "utf8",
);
const renderSh = readFileSync(
  fileURLToPath(new URL("render.sh", sceneDir)),
  "utf8",
);

type Knobs = Record<string, number | string>;
interface SceneExpr {
  both?: Knobs;
  L?: Knobs;
  R?: Knobs;
}

/** scene.py's EXPR, read as written: `dict(a=1)` is an object literal once its keys are quoted. */
function sceneExpr(): Record<string, SceneExpr> {
  const start = scenePy.indexOf("EXPR = {");
  const end = scenePy.indexOf("\ndef eye_fields");
  const body = scenePy
    .slice(start + "EXPR = ".length, end)
    .replace(/#[^\n]*/g, "")
    .replace(/dict\(/g, "{")
    .replace(/\)/g, "}")
    .replace(/([A-Za-z_][A-Za-z0-9_]*)=/g, '"$1":');
  return new Function(`return ${body}`)() as Record<string, SceneExpr>;
}

/** A scene default (`P` in scene.py), e.g. look_amt=0.8. */
function sceneDefault(key: string): number {
  const m = new RegExp(`[ (,]${key}=(-?[0-9.]+)`).exec(scenePy);
  if (!m?.[1]) throw new Error(`no default for ${key}`);
  return Number(m[1]);
}

/** The shipped icon's eye knobs (render.sh `common`). */
function shipped(key: string): number {
  const m = new RegExp(`\\b${key}=(-?[0-9.]+)`).exec(renderSh);
  if (!m?.[1]) throw new Error(`render.sh sets no ${key}`);
  return Number(m[1]);
}

const EXPR = sceneExpr();
const rad = (d: number): number => (d * Math.PI) / 180;

/** eye_fields, transcribed: the shapes the scene cuts for one eye of one expression. */
function sceneEye(name: string, side: Side) {
  const s = side === "L" ? -1 : 1;
  const ex = EXPR[name] ?? {};
  const base: Knobs = {
    eye_r: shipped("eye_r"),
    look: shipped("look"),
    pupil_r: shipped("pupil_r"),
    hl_r: shipped("hl_r"),
    look_amt: sceneDefault("look_amt"),
    eye_h: sceneDefault("eye_h"),
    lid: sceneDefault("lid"),
    lid_lo: sceneDefault("lid_lo"),
    lid_tilt: sceneDefault("lid_tilt"),
    hl: sceneDefault("hl"),
  };
  const Q = { ...base, ...ex.both, ...ex[side] } as Record<string, unknown> & {
    eye_r: number;
    look: number;
    pupil_r: number;
    hl_r: number;
    look_amt: number;
    eye_h: number;
    lid: number;
    lid_lo: number;
    lid_tilt: number;
    hl: number;
  };
  const r = Q.eye_r * ((Q["r_k"] as number | undefined) ?? 1);
  const kind = (Q["kind"] as string | undefined) ?? "open";
  if (kind === "arc" || kind === "sleep") {
    const up = kind === "arc";
    const half = rad(up ? 62 : 58);
    const ra = r * 0.82;
    // arc_sdf(x, z + off*r, ...): the arc's centre sits at z = -off*r.
    const cz = up ? -0.45 * r : 0.35 * r;
    return {
      kind,
      r,
      ra,
      cz,
      stroke: r * 0.2,
      halfWidth: ra * Math.sin(half),
      zEnd: cz + (up ? 1 : -1) * ra * Math.cos(half),
      sag: (up ? 1 : -1) * ra * (1 - Math.cos(half)),
    };
  }
  const hw = r;
  const hh = r * Q.eye_h;
  const pr = r * Q.pupil_r;
  const la = rad(Q.look);
  const top = Q.lid ? hh * (1 - 2 * Q.lid) : hh;
  let pcz = Math.sin(la) * (hh - pr) * Q.look_amt;
  if (Q.lid) pcz = Math.min(pcz, top - pr * 0.55);
  const pcx = Math.cos(la) * (hw - pr) * Q.look_amt;
  const lights: { x: number; z: number; r: number }[] = [];
  if (Q.hl) {
    lights.push({ x: pcx - pr * 0.38, z: pcz + pr * 0.38, r: pr * Q.hl_r });
    if (Q["hl2"])
      lights.push({
        x: pcx + pr * 0.36,
        z: pcz - pr * 0.36,
        r: pr * Q.hl_r * 0.5,
      });
  }
  return {
    kind,
    r,
    hw,
    hh,
    zTop: hh * (1 - 2 * Q.lid),
    zBot: -hh * (1 - 2 * Q.lid_lo),
    slope: Math.tan(rad(Q.lid_tilt)) * s,
    pupil: { x: pcx, z: pcz, r: pr },
    lights,
  };
}

const close = (a: number, b: number, eps = 1e-9): void => {
  expect(Math.abs(a - b)).toBeLessThan(eps);
};

describe("the rig draws every expression the scene renders", () => {
  it("knows every expression in scene.py's EXPR, waking and away included, and no other", () => {
    expect([...EXPRESSIONS].sort()).toEqual(Object.keys(EXPR).sort());
    expect(EXPRESSIONS).toContain("waking");
    expect(EXPRESSIONS).toContain("away");
  });

  for (const name of Object.keys(EXPR)) {
    for (const side of ["L", "R"] as const) {
      it(`${name}, ${side === "L" ? "his right" : "his left"} eye: lids, pupil and catchlights as eye_fields cuts them`, () => {
        const want = sceneEye(name, side);
        const got = eyeShape(eyeTarget(name as ExprName, side), side, 0);
        close(got.r, want.r);
        if (want.kind === "open") {
          expect(got.inlay).toBe(true);
          expect(got.closed.alpha).toBe(0);
          close(got.hw, want.hw!);
          close(got.hh, want.hh!);
          close(got.zTop, want.zTop!);
          close(got.zBot, want.zBot!);
          close(got.slope, want.slope!);
          close(got.pupil.x, want.pupil!.x);
          close(got.pupil.z, want.pupil!.z);
          close(got.pupil.r, want.pupil!.r);
          const lit = got.catchlights.filter((c) => c.alpha > 0);
          expect(lit).toHaveLength(want.lights!.length);
          lit.forEach((c, i) => {
            close(c.x, want.lights![i]!.x);
            close(c.z, want.lights![i]!.z);
            close(c.r, want.lights![i]!.r);
            close(c.alpha, 1);
          });
        } else {
          // Shut: no inlay at all, one bone stroke along the scene's arc.
          expect(got.inlay).toBe(false);
          const c = got.closed;
          close(c.alpha, 1);
          close(c.stroke, want.stroke!);
          close(c.halfWidth, want.halfWidth!);
          close(c.zEnd, want.zEnd!);
          close(c.sag, want.sag!);
          close(c.circle!.R, want.ra!);
          close(c.circle!.cz, want.cz!);
        }
      });
    }
  }
});

/** Every number the renderer reads off one eye, flattened, to measure how far a frame moves. The
 * pupil and its catchlights count by how much of them shows between the lids, and the bone at the
 * eye's middle is the inlay's height plus the closed stroke's inked thickness, so the hand-off from
 * a sliver of enamel to the closed line is measured as what is seen. */
function drawn(state: EyeState, side: Side, blink: number): number[] {
  const g = eyeShape(state, side, blink);
  const c = g.closed;
  const vis = g.inlay ? g.aperture : 0;
  return [
    g.zTop,
    g.zBot,
    vis * g.pupil.x,
    vis * g.pupil.z,
    vis * g.pupil.r,
    ...g.catchlights.map((l) => vis * l.alpha * l.r),
    (g.inlay ? Math.max(0, g.zTop - g.zBot) : 0) + c.alpha * 2 * c.stroke,
    c.halfWidth,
    c.zEnd,
    c.sag,
  ];
}

const jump = (a: number[], b: number[]): number =>
  Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))));

describe("the rig moves without jumps", () => {
  it("a blink closes and opens continuously, and is over in its own time", () => {
    expect(blinkAt(-1)).toBe(0);
    expect(blinkAt(0)).toBe(0);
    const total = BLINK.closeMs + BLINK.holdMs + BLINK.openMs;
    expect(blinkAt(total)).toBe(0);
    expect(blinkAt(BLINK.closeMs + 1)).toBe(1);
    let prev = 0;
    for (let t = 0; t <= total; t += 1) {
      const b = blinkAt(t);
      expect(Math.abs(b - prev)).toBeLessThan(0.03);
      prev = b;
    }
  });

  it("a blink drawn frame by frame never jumps, in every expression", () => {
    for (const name of EXPRESSIONS) {
      for (const side of ["L", "R"] as const) {
        const state = eyeTarget(name, side);
        let prev = drawn(state, side, 0);
        for (let t = 0; t <= 260; t += 1) {
          const next = drawn(state, side, blinkAt(t));
          expect(jump(prev, next), `${name} ${side} at ${t} ms`).toBeLessThan(
            0.03,
          );
          prev = next;
        }
      }
    }
  });

  it("every change of expression eases without a jump, the eyes shutting and opening included", () => {
    const timing = { saccadeMs: 90, lidsMs: 170 };
    for (const from of EXPRESSIONS) {
      for (const to of EXPRESSIONS) {
        for (const side of ["L", "R"] as const) {
          let cur = eyeTarget(from, side);
          const target = eyeTarget(to, side);
          let prev = drawn(cur, side, 0);
          // 1 ms steps, so a jump is a discontinuity and not merely a fast frame
          let worst = 0;
          let at = 0;
          for (let f = 0; f < 700; f++) {
            cur = stepEye(cur, target, 1, timing, false);
            const next = drawn(cur, side, 0);
            const j = jump(prev, next);
            if (j > worst) [worst, at] = [j, f];
            prev = next;
          }
          expect(worst, `${from} to ${to}, ${side}, at ${at} ms`).toBeLessThan(
            0.03,
          );
          // and it arrives: the eye is drawn as the target expression is
          expect(jump(prev, drawn(target, side, 0))).toBeLessThan(0.01);
        }
      }
    }
  }, 30_000);

  it("a gaze that follows a point moves continuously as the point does", () => {
    let prev = gazeToward(-300, 40, 100);
    for (let x = -300; x <= 300; x += 1) {
      const g = gazeToward(x, 40, 100);
      expect(Math.hypot(g[0] - prev[0], g[1] - prev[1])).toBeLessThan(0.05);
      expect(Math.hypot(g[0], g[1])).toBeLessThanOrEqual(0.92 + 1e-9);
      prev = g;
    }
  });
});

describe("reduced motion", () => {
  it("an expression change is instant", () => {
    const timing = { saccadeMs: 90, lidsMs: 170 };
    for (const side of ["L", "R"] as const) {
      const next = stepEye(
        eyeTarget("watching", side),
        eyeTarget("delighted", side),
        16,
        timing,
        true,
      );
      expect(drawn(next, side, 0)).toEqual(
        drawn(eyeTarget("delighted", side), side, 0),
      );
    }
  });

  it("he never blinks and never drifts on his own", () => {
    const rig = new EyeRig({
      expression: "watching",
      reduce: true,
      random: () => 0.5,
    });
    const first = JSON.stringify(rig.shapes());
    for (let i = 0; i < 60 * 60; i++) rig.step(1 / 60);
    expect(rig.blinkAmount).toBe(0);
    expect(JSON.stringify(rig.shapes())).toBe(first);
  });

  it("with motion allowed he does blink, on his own clock", () => {
    const rig = new EyeRig({
      expression: "watching",
      reduce: false,
      random: () => 0.5,
    });
    let peak = 0;
    for (let i = 0; i < 60 * 10; i++) {
      rig.step(1 / 60);
      peak = Math.max(peak, rig.blinkAmount);
    }
    expect(peak).toBe(1);
  });

  it("a shut eye opens looking where it last looked", () => {
    const rig = new EyeRig({
      expression: "watching",
      reduce: true,
      random: () => 0.5,
    });
    rig.look([-0.8, -0.3]);
    rig.step(1 / 60);
    const before = rig.shapes().R.pupil;
    rig.setExpression("asleep");
    rig.step(1 / 60);
    rig.setExpression("watching");
    rig.step(1 / 60);
    const after = rig.shapes().R.pupil;
    close(after.x, before.x);
    close(after.z, before.z);
  });
});
