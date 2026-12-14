// Where his eyes sit on a plate: the scene's own camera and his pose, as scene.py builds them, so
// an eye drawn on the page lands where the render would have cut it. A plate set carries its
// camera as data (its manifest.json, beside its pictures; docs/design/crosstopher/web/README.md),
// so a new crop is a new folder of renders and a manifest, never a change here.
//
// Each eye comes back as an affine frame on the plate: its centre `o` and where one body unit
// along his face's x and z goes (`ex`, `ez`), all as fractions of the plate's width and height.
// Pure.
import { EYES } from "./rig";

type Vec2 = readonly [number, number];
export interface EyeFrame {
  o: Vec2;
  ex: Vec2;
  ez: Vec2;
}
export interface Frames {
  L: EyeFrame;
  R: EyeFrame;
  /** Between his eyes, on the plate: what he looks out from. */
  centre: Vec2;
  /** His face's width as a share of the plate's width: how far is "far" for his gaze. */
  span: number;
}

/** A point on an eye's face (body units, the eye's centre at the origin) on the plate, as
 * fractions of its width and height: what draw.ts's per-eye transform does to every point it inks. */
export function onPlate(F: EyeFrame, x: number, z: number): Vec2 {
  return [
    F.o[0] + x * F.ex[0] + z * F.ez[0],
    F.o[1] + x * F.ex[1] + z * F.ez[1],
  ];
}

/** scene.py's camera args (render's `--set`), as rendered. Absent ones take scene.py's defaults. */
export interface CameraArgs {
  lens: number;
  frame: number;
  cam_el?: number;
  cam_az?: number;
  aim_x?: number;
  aim_y?: number;
  aim_z?: number;
  cam_roll?: number;
}

/** scene.py's pose args for him. Absent ones are scene.py's defaults: 0, but `roll`, his hand-set lean, is -4. */
export interface PoseArgs {
  bx?: number;
  by?: number;
  bz?: number;
  roll?: number;
  yaw?: number;
  pitch?: number;
}

/** Where the eyes sit on his face, body units. Absent, the shipped icon's (render.sh). */
export interface EyePlacement {
  eye_x?: number;
  eye_z?: number;
  eye_gap?: number;
  /** His front face's depth: -(c + crown) for the shipped tile. */
  face_y?: number;
}

export interface PlateFiles {
  /** The room behind him, opaque: an <img> under the canvas. Absent: nothing behind him. */
  plate?: string;
  /** The same room with the gold lamp flaring, faded in over `plate`. */
  bright?: string;
  /** The room with no cell next door (lamp `gone`). */
  gone?: string;
  /** Him alone, straight alpha, drawn on the canvas under his eyes. Absent: he is in `plate`. */
  him?: string;
  /** Him beside no cell, for `gone`. */
  himGone?: string;
}

/** A plate set's manifest.json. */
export interface PlateManifest {
  name: string;
  about?: string;
  /** The plate's pixel size as rendered (--w, --h). */
  size: readonly [number, number];
  camera: CameraArgs;
  pose?: PoseArgs;
  eyes?: EyePlacement;
  /** His layer's box on the plate in plate pixels (x, y, width, height): where `him` was cropped
   * from. Absent when he is in the plate itself. */
  him?: readonly [number, number, number, number];
  /** Where the plate's box sits when the stage is another shape (object-position, 0..1 each). */
  align?: readonly [number, number];
  files: { light: PlateFiles; dark: PlateFiles };
}

function num(v: unknown, what: string): number {
  if (typeof v !== "number" || !Number.isFinite(v))
    throw new Error(`plate manifest: ${what} must be a number`);
  return v;
}
function opt(v: unknown, what: string): number | undefined {
  return v === undefined ? undefined : num(v, what);
}
function tuple<N extends number>(v: unknown, n: N, what: string): number[] {
  if (!Array.isArray(v) || v.length !== n)
    throw new Error(`plate manifest: ${what} must be ${n} numbers`);
  return v.map((x, i) => num(x, `${what}[${i}]`));
}
function obj(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== "object" || v === null)
    throw new Error(`plate manifest: ${what} must be an object`);
  return v as Record<string, unknown>;
}
function files(v: unknown, what: string): PlateFiles {
  const o = obj(v, what);
  const out: PlateFiles = {};
  for (const k of ["plate", "bright", "gone", "him", "himGone"] as const) {
    const f = o[k];
    if (f === undefined) continue;
    if (typeof f !== "string")
      throw new Error(`plate manifest: ${what}.${k} must be a file name`);
    out[k] = f;
  }
  if (!out.plate && !out.him)
    throw new Error(`plate manifest: ${what} needs a plate or him`);
  return out;
}

/** Read a manifest.json, refusing anything malformed rather than drawing his eyes in the wrong
 * place. */
export function parseManifest(raw: unknown): PlateManifest {
  const m = obj(raw, "manifest");
  if (typeof m["name"] !== "string")
    throw new Error("plate manifest: name must be a string");
  const c = obj(m["camera"], "camera");
  const camera: CameraArgs = {
    lens: num(c["lens"], "camera.lens"),
    frame: num(c["frame"], "camera.frame"),
  };
  for (const k of [
    "cam_el",
    "cam_az",
    "aim_x",
    "aim_y",
    "aim_z",
    "cam_roll",
  ] as const) {
    const v = opt(c[k], `camera.${k}`);
    if (v !== undefined) camera[k] = v;
  }
  const pose: PoseArgs = {};
  if (m["pose"] !== undefined) {
    const p = obj(m["pose"], "pose");
    for (const k of ["bx", "by", "bz", "roll", "yaw", "pitch"] as const) {
      const v = opt(p[k], `pose.${k}`);
      if (v !== undefined) pose[k] = v;
    }
  }
  const eyes: EyePlacement = {};
  if (m["eyes"] !== undefined) {
    const e = obj(m["eyes"], "eyes");
    for (const k of ["eye_x", "eye_z", "eye_gap", "face_y"] as const) {
      const v = opt(e[k], `eyes.${k}`);
      if (v !== undefined) eyes[k] = v;
    }
  }
  const f = obj(m["files"], "files");
  const size = tuple(m["size"], 2, "size") as [number, number];
  return {
    name: m["name"],
    ...(typeof m["about"] === "string" && { about: m["about"] }),
    size,
    camera,
    pose,
    eyes,
    ...(m["him"] !== undefined && {
      him: tuple(m["him"], 4, "him") as [number, number, number, number],
    }),
    ...(m["align"] !== undefined && {
      align: tuple(m["align"], 2, "align") as [number, number],
    }),
    files: {
      light: files(f["light"], "files.light"),
      dark: files(f["dark"], "files.dark"),
    },
  };
}

/** His crowned front face, y in body units (scene.py: c = 0.3 plus the crown). */
const FACE_Y = -(0.3 + 0.045);
/** His lean when a pose names none (scene.py's default). */
const SCENE_ROLL = -4;
/** His half width, body units (the shipped `a`). */
const HALF_WIDTH = 0.66;

type Vec3 = [number, number, number];
const rad = (d: number): number => (d * Math.PI) / 180;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A point on his body (body units) to a point on the plate (fractions), as scene.py's camera
 * (a 36 mm sensor fitted horizontally, aimed at `aim`, rolled about its view) sees it. */
/** What the camera reads off a manifest: the render's size, camera, pose and eye placement. */
export type PlateGeometry = Pick<
  PlateManifest,
  "size" | "camera" | "pose" | "eyes"
>;

function projector(
  m: PlateGeometry,
): (x: number, y: number, z: number) => Vec2 {
  const [W, H] = m.size;
  const C = m.camera;
  const P = m.pose ?? {};
  const dist = (C.frame / 2) * (C.lens / 18);
  const el = rad(C.cam_el ?? 0);
  const az = rad(C.cam_az ?? 0);
  const tgt: Vec3 = [C.aim_x ?? 0, C.aim_y ?? 0, C.aim_z ?? 0];
  const cam: Vec3 = [
    tgt[0] + dist * Math.sin(az) * Math.cos(el),
    tgt[1] - dist * Math.cos(az) * Math.cos(el),
    tgt[2] + dist * Math.sin(el),
  ];
  const f = norm(sub(tgt, cam));
  const r0 = norm(cross(f, [0, 0, 1]));
  const u0 = cross(r0, f);
  // cam_roll turns the camera about its own view axis (rotate_axis("Z")).
  const k = rad(C.cam_roll ?? 0);
  const r: Vec3 = [
    r0[0] * Math.cos(k) + u0[0] * Math.sin(k),
    r0[1] * Math.cos(k) + u0[1] * Math.sin(k),
    r0[2] * Math.cos(k) + u0[2] * Math.sin(k),
  ];
  const u: Vec3 = [
    -r0[0] * Math.sin(k) + u0[0] * Math.cos(k),
    -r0[1] * Math.sin(k) + u0[1] * Math.cos(k),
    -r0[2] * Math.sin(k) + u0[2] * Math.cos(k),
  ];
  const focal = W / 2 / (18 / C.lens);
  const cr = Math.cos(rad(P.roll ?? SCENE_ROLL));
  const sr = Math.sin(rad(P.roll ?? SCENE_ROLL));
  const cy = Math.cos(rad(P.yaw ?? 0));
  const sy = Math.sin(rad(P.yaw ?? 0));
  const cp = Math.cos(rad(P.pitch ?? 0));
  const sp = Math.sin(rad(P.pitch ?? 0));
  return (x, y, z) => {
    // scene.py: T @ Rot(roll, Y) @ Rot(yaw, Z) @ Rot(pitch, X)
    const y1 = y * cp - z * sp;
    const z1 = y * sp + z * cp;
    const x2 = x * cy - y1 * sy;
    const y2 = x * sy + y1 * cy;
    const x3 = x2 * cr + z1 * sr;
    const z3 = -x2 * sr + z1 * cr;
    const d = sub([(P.bx ?? 0) + x3, (P.by ?? 0) + y2, (P.bz ?? 0) + z3], cam);
    const w = dot(d, f);
    return [
      (W / 2 + (focal * dot(d, r)) / w) / W,
      (H / 2 - (focal * dot(d, u)) / w) / H,
    ];
  };
}

/** His eyes' frames on a plate set. */
export function framesFor(m: PlateGeometry): Frames {
  const P = projector(m);
  const ex0 = m.eyes?.eye_x ?? EYES.eye_x;
  const ez0 = m.eyes?.eye_z ?? EYES.eye_z;
  const gap = m.eyes?.eye_gap ?? EYES.eye_gap;
  const fy = m.eyes?.face_y ?? FACE_Y;
  const one = (s: -1 | 1): EyeFrame => {
    const x = ex0 + (s * gap) / 2;
    const k = 0.2;
    const o = P(x, fy, ez0);
    const ex = P(x + k, fy, ez0);
    const ez = P(x, fy, ez0 + k);
    return {
      o,
      ex: [(ex[0] - o[0]) / k, (ex[1] - o[1]) / k],
      ez: [(ez[0] - o[0]) / k, (ez[1] - o[1]) / k],
    };
  };
  const left = P(-HALF_WIDTH, fy, ez0);
  const right = P(HALF_WIDTH, fy, ez0);
  return {
    L: one(-1),
    R: one(1),
    centre: P(ex0, fy, ez0),
    span: Math.hypot(
      right[0] - left[0],
      (right[1] - left[1]) * (m.size[1] / m.size[0]),
    ),
  };
}

/** A flat face: no camera, his face square on and filling the box. One body unit is half the box
 * over his half width. */
export const FLAT: Frames = (() => {
  const k = 0.5 / HALF_WIDTH;
  const one = (s: -1 | 1): EyeFrame => ({
    o: [0.5 + ((s * EYES.eye_gap) / 2) * k, 0.5 - 0.1 * k],
    ex: [k, 0],
    ez: [0, -k],
  });
  return { L: one(-1), R: one(1), centre: [0.5, 0.5 - 0.1 * k], span: 1 };
})();
