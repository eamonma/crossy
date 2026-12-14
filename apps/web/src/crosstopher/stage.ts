// The live stage: one canvas that draws his body (a render on a transparent ground, his shadow in
// its alpha) and his eyes in the same pass, so body and eyes are never a frame apart. Under it, in
// the component, one static plate <img> (the grid, the gold, the light). Every picture is fetched
// and decoded before it may be drawn: never him over no room, never eyes floating on nothing.
//
// What he is drawn on is a plate set (plates.ts): its pictures and the camera they were rendered
// with. No set is a flat face: eyes only, over a face the caller draws.
//
// One animation loop serves every stage on the page, and it stops when none is on screen or the
// tab is hidden.
import { FLAT } from "./camera";
import type { Frames } from "./camera";
import { LOOKS, drawEyes, flatLook } from "./draw";
import type { EyeLook, PlateRect } from "./draw";
import type { PlateSet } from "./plates";
import { EyeRig, gazeToward } from "./rig";
import type { ExprName } from "./rig";

export type Theme = "light" | "dark";
export type LampState = "on" | "bright" | "gone";

/** A set's pictures for a theme and lamp. `gone` falls back to the lit room when a set has no
 * room without a cell; `bright` needs the set's flared plate. */
export function plateUrls(
  set: PlateSet | null,
  theme: Theme,
  lamp: LampState,
): { plate: string | null; glow: string | null; body: string | null } {
  if (!set) return { plate: null, glow: null, body: null };
  const f = set.urls[theme];
  const gone =
    lamp === "gone" && (f.gone !== undefined || f.himGone !== undefined);
  return {
    plate: (gone ? f.gone : f.plate) ?? f.plate ?? null,
    glow: gone ? null : (f.bright ?? null),
    body: (gone ? f.himGone : f.him) ?? f.him ?? null,
  };
}

/** Fetch and decode an image off screen; resolves once it can be drawn without a flash. */
export function decoded(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  return img.decode().then(
    () => img,
    () => img,
  );
}

export interface Attend {
  /** A page point (client coordinates) or an element whose centre he looks at. */
  readonly x?: number;
  readonly y?: number;
  readonly element?: Element | null;
  /** How far away, in face widths, his eyes reach their stops. Default 1.6. */
  readonly reach?: number;
}

export class Stage {
  readonly rig: EyeRig;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly frames: Frames;
  private look: EyeLook;
  private body: HTMLImageElement | null = null;
  private attendTo: Attend | null = null;
  private dirty = true;
  visible = true;
  /** Where the plate's box sits when the stage is another shape (object-position). */
  align: readonly [number, number];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly set: PlateSet | null,
    opts: {
      theme: Theme;
      expression: ExprName;
      reduce: boolean;
      ink?: string;
    },
  ) {
    this.ctx = canvas.getContext("2d");
    this.frames = set ? set.frames : FLAT;
    this.align = set?.manifest.align ?? [0.5, 0.5];
    this.look = this.lookFor(opts.theme, opts.ink);
    this.rig = new EyeRig({
      expression: opts.expression,
      reduce: opts.reduce,
    });
  }

  private lookFor(theme: Theme, ink?: string): EyeLook {
    if (!this.set)
      return flatLook(ink ?? (theme === "dark" ? "#0b0b0a" : "#21201c"));
    return LOOKS[theme];
  }

  setLook(theme: Theme, ink?: string): void {
    this.look = this.lookFor(theme, ink);
    this.dirty = true;
  }

  /** His body, decoded; null when the set has none to draw (he is in the plate, or flat). */
  setBody(img: HTMLImageElement | null): void {
    this.body = img;
    this.ready = true;
    this.dirty = true;
  }
  /** Nothing of him, eyes included, is drawn until his pictures are decoded. */
  private ready = false;

  setExpression(name: ExprName): void {
    this.rig.setExpression(name);
    this.dirty = true;
  }

  setReduce(reduce: boolean): void {
    this.rig.reduce = reduce;
    this.dirty = true;
  }

  attend(a: Attend | null): void {
    this.attendTo = a;
    if (a === null) this.rig.look(null);
    else this.aim();
  }

  /** A gaze vector, straight (the board wake knows exactly where the square is). */
  gaze(g: readonly [number, number] | null): void {
    this.attendTo = null;
    this.rig.look(g);
  }

  /** The plate's rect on a w by h canvas, as object-fit: cover places it. */
  plate(w: number, h: number): PlateRect {
    if (!this.set) return [0, 0, w, h];
    const [W, H] = this.set.manifest.size;
    const aspect = W / H;
    const pw = Math.max(w, h * aspect);
    const ph = pw / aspect;
    return [(w - pw) * this.align[0], (h - ph) * this.align[1], pw, ph];
  }

  private aim(): void {
    const a = this.attendTo;
    if (a === null) return;
    let x = a.x;
    let y = a.y;
    if (a.element) {
      const r = a.element.getBoundingClientRect();
      x = r.left + r.width / 2;
      y = r.top + r.height / 2;
    }
    if (x === undefined || y === undefined) return;
    const box = this.canvas.getBoundingClientRect();
    const [px, py, pw, ph] = this.plate(box.width, box.height);
    const f = this.frames;
    const fx = box.left + px + f.centre[0] * pw;
    const fy = box.top + py + f.centre[1] * ph;
    this.rig.look(gazeToward(x - fx, y - fy, (a.reach ?? 1.6) * f.span * pw));
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      // Resizing clears a canvas: repaint in the same task, so no frame is blank.
      this.draw();
    }
  }

  step(dt: number): void {
    if (this.attendTo?.element) this.aim();
    const moved = this.rig.step(dt);
    if (moved || this.dirty) this.draw();
  }

  draw(): void {
    this.dirty = false;
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (this.set && !this.ready) return;
    const rect = this.plate(W, H);
    const [x, y, w, h] = rect;
    if (this.set && this.body) {
      const [PW, PH] = this.set.manifest.size;
      const b = this.set.manifest.him ?? [0, 0, PW, PH];
      ctx.drawImage(
        this.body,
        x + (b[0] / PW) * w,
        y + (b[1] / PH) * h,
        (b[2] / PW) * w,
        (b[3] / PH) * h,
      );
    }
    drawEyes(ctx, this.frames, this.rig.shapes(), this.look, rect);
  }
}

// ---------------------------------------------------------------- the one loop
const stages = new Set<Stage>();
let raf = 0;
let last = 0;

function running(): boolean {
  if (typeof document !== "undefined" && document.hidden) return false;
  for (const s of stages) if (s.visible) return true;
  return false;
}

function frame(t: number): void {
  raf = 0;
  const dt = last === 0 ? 1 / 60 : Math.min(0.05, (t - last) / 1000);
  last = t;
  for (const s of stages) if (s.visible) s.step(dt);
  if (running()) raf = requestAnimationFrame(frame);
  else last = 0;
}

/** Start the loop if anything needs it; call after any change to visibility or membership. */
export function wake(): void {
  if (raf === 0 && running()) {
    last = 0;
    raf = requestAnimationFrame(frame);
  }
}

let listening = false;
export function addStage(s: Stage): () => void {
  stages.add(s);
  if (!listening && typeof document !== "undefined") {
    listening = true;
    document.addEventListener("visibilitychange", wake);
  }
  wake();
  return () => {
    stages.delete(s);
  };
}
