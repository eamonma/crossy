// The one thing that moves when the board steps back: how far back it is, and where round it each person is
// on their way to. Drawn a frame at a time and straight onto the elements, so nothing in the room renders
// again for it, and a finger or a press can take over at any moment. With the board at its own size there is
// no frame, no style and nothing here at all.
import { EDGE, edgeOf, nearest, spotAt } from "./places";
import type { Back, Box } from "./places";

interface Spring {
  x: number;
  v: number;
  to: number;
  speed: number;
}
const speedOf = (seconds: number): number => (2 * Math.PI) / seconds;
const spring = (x: number, seconds: number): Spring => ({
  x,
  v: 0,
  to: x,
  speed: speedOf(seconds),
});
/** One step of a spring with no bounce. False once it has arrived. */
function step(s: Spring, dt: number): boolean {
  if (s.x === s.to && s.v === 0) return false;
  for (let left = dt; left > 0; left -= 0.004) {
    const t = Math.min(left, 0.004);
    s.v += (-s.speed * s.speed * (s.x - s.to) - 2 * s.speed * s.v) * t;
    s.x += s.v * t;
  }
  if (Math.abs(s.x - s.to) < 0.0004 && Math.abs(s.v) < 0.004) {
    s.x = s.to;
    s.v = 0;
  }
  return true;
}
const clamp = (v: number, a: number, b: number): number =>
  Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Past an end a finger moves the board less and less. */
const rubber = (x: number, a: number, b: number): number =>
  x < a ? a - (a - x) * 0.35 : x > b ? b + (x - b) * 0.2 : x;

/** Somebody, or a free colour, on the page: an element whose middle stands on their place. */
export interface Placed {
  readonly key: string;
  readonly el: HTMLElement;
  /** Where round the board (places.ts), and how far out from its edge its middle is. */
  readonly walk: number;
  readonly out: number;
  /** A free colour, and how it comes: how big it is, when, and from which side (places.ts, `Colour`). */
  readonly colour?: {
    readonly size: number;
    readonly after: number;
    readonly side: 1 | -1;
  };
}

export interface Picture {
  readonly board: HTMLElement;
  /** The board as it is solved on. */
  readonly from: Box;
  readonly back: Back;
  /** Everything beside the board that fades with the distance. */
  readonly layer: HTMLElement;
  readonly placed: readonly Placed[];
}

const FADE_MS = 110;

/** The free colours come out from under the board in one wave from the reader's own place, both ways round,
 * and go back the way they came. The last sets off this long after the first, in lengths of one's own way. */
const WAVE = 0.7;
const OUT_SECONDS = 0.5;
const IN_SECONDS = 0.36;
/** How far along the edge each comes from, toward the reader, in walks. */
const LEAN = 0.1;
/** Nearer the board's own size than this nobody is drawn, so nobody walks: they are where they stand. */
const UNSEEN = 0.95;
/** How far back the board is before the colours set off. */
const BACK_ENOUGH = 0.2;

export class Camera {
  private picture: Picture | null = null;
  /** 1 with the board at its own size, 0 stepped back. */
  private readonly depth = spring(1, 0.36);
  private readonly walks = new Map<string, Spring>();
  /** 0 with every free colour under the board, 1 with every one in its place. */
  private readonly fan = spring(0, OUT_SECONDS);
  /** Reduce Motion: they fade where they stand. */
  private fades = false;
  private raf = 0;
  private last = 0;
  private finger: {
    readonly from: number;
    was: number;
    at: number;
    v: number;
  } | null = null;
  private fading: Animation | null = null;
  /** The next picture is of the board stepped back already, and comes in with a fade. */
  private fadeIn = false;

  /** `arrived` is called whenever nothing is moving any more, with whether the board is at its own size and
   * whether the free colours are out. */
  constructor(
    private readonly arrived: (atBoard: boolean, coloursOut: boolean) => void,
  ) {}

  /** What there is to draw now. Somebody whose place changed walks there the short way, if they are seen. */
  show(picture: Picture | null): void {
    if (picture === null) {
      this.stop();
      return;
    }
    if (this.picture !== null && this.picture.board !== picture.board)
      this.clean();
    this.picture = picture;
    const seen = new Set<string>();
    for (const { key, walk, colour } of picture.placed) {
      seen.add(key);
      const s = this.walks.get(key);
      const unseen =
        colour === undefined ? this.depth.x > UNSEEN : this.fan.x === 0;
      if (s === undefined || unseen) this.walks.set(key, spring(walk, 0.5));
      else s.to = nearest(walk, s.x);
    }
    for (const key of this.walks.keys())
      if (!seen.has(key)) this.walks.delete(key);
    this.paint();
    if (this.fadeIn) {
      this.fadeIn = false;
      for (const el of [picture.board, picture.layer])
        el.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
    }
    this.wake();
  }

  /** Go to the board or away from it. `still` for Reduce Motion: a short fade, and nothing grows or shrinks. */
  go(toBoard: boolean, still: boolean): void {
    const to = toBoard ? 1 : 0;
    this.depth.to = to;
    if (still && this.picture === null) {
      this.depth.x = to;
      this.depth.v = 0;
      this.fadeIn = true;
      return;
    }
    if (!still || this.picture === null || this.depth.x === to) {
      this.wake();
      return;
    }
    const { board, layer } = this.picture;
    this.fading?.cancel();
    const out = board.animate([{ opacity: 1 }, { opacity: 0 }], FADE_MS);
    layer.animate([{ opacity: 1 }, { opacity: 0 }], FADE_MS);
    this.fading = out;
    out.onfinish = () => {
      this.fading = null;
      this.depth.x = this.depth.to;
      this.depth.v = 0;
      this.paint();
      board.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
      layer.animate([{ opacity: 0 }, { opacity: 1 }], FADE_MS);
      this.wake();
    };
  }

  /** Bring the free colours out, or put them back. Either can be said at any moment. */
  colours(out: boolean, still: boolean): void {
    this.fan.to = out ? 1 : 0;
    this.fan.speed = speedOf(out ? OUT_SECONDS : IN_SECONDS);
    this.fades = still;
    this.paint();
    this.wake();
  }

  /** A pinch begins. */
  hold(): void {
    this.finger = {
      from: this.scale(),
      was: this.scale(),
      at: performance.now(),
      v: 0,
    };
  }

  /** A pinch goes on. Whether the board is nearer to being stepped back than to its own size. */
  pinch(scale: number): boolean {
    const { finger, picture } = this;
    if (finger === null || picture === null) return this.depth.to === 0;
    const { ratio } = picture.back;
    const s = rubber(finger.from * scale, ratio, 1);
    const now = performance.now();
    const dt = (now - finger.at) / 1000;
    if (dt > 0.004) {
      finger.v = finger.v * 0.5 + ((s - finger.was) / dt) * 0.5;
      finger.was = s;
      finger.at = now;
    }
    this.depth.x = this.depth.to = (s - ratio) / (1 - ratio);
    this.depth.v = 0;
    this.wake();
    return this.isBack(finger.from, s);
  }

  /** The fingers are up: whether it settles stepped back. The caller says where to with `go`. */
  release(): boolean {
    const { finger, picture } = this;
    this.finger = null;
    if (finger === null || picture === null) return false;
    const { ratio } = picture.back;
    // Fingers that stopped before they lifted throw nothing, and nor does a trackpad, which says that it is
    // over only by going quiet.
    const v = performance.now() - finger.at > 60 ? 0 : finger.v;
    this.depth.v = clamp(v / (1 - ratio), -9, 9);
    return this.isBack(finger.from, finger.was + v * 0.12);
  }

  /** Three tenths of the way is enough to mean it, whichever way that is. */
  private isBack(from: number, s: number): boolean {
    const { ratio } = this.picture!.back;
    const began = from < (1 + ratio) / 2;
    return began ? s < ratio + (1 - ratio) * 0.3 : s < 1 - (1 - ratio) * 0.3;
  }

  /** The board as it was before any of this, at once. */
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.fading?.cancel();
    this.fading = null;
    this.clean();
    this.picture = null;
    this.fadeIn = false;
    this.finger = null;
    this.walks.clear();
    this.depth.x = this.depth.to = 1;
    this.depth.v = 0;
    this.fan.x = this.fan.to = 0;
    this.fan.v = 0;
  }

  private clean(): void {
    const board = this.picture?.board;
    if (board === undefined) return;
    board.style.removeProperty("transform");
    board.style.removeProperty("will-change");
    board.style.removeProperty("--around-lift");
  }

  private scale(): number {
    const ratio = this.picture?.back.ratio ?? 1;
    return ratio + (1 - ratio) * this.depth.x;
  }

  private wake(): void {
    if (this.raf !== 0) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private readonly frame = (now: number): void => {
    this.raf = 0;
    if (this.picture === null) return;
    const dt = clamp((now - this.last) / 1000, 0.001, 0.032);
    this.last = now;
    let moving = this.finger !== null;
    if (this.finger === null && this.fading === null)
      moving = step(this.depth, dt) || moving;
    for (const s of this.walks.values()) moving = step(s, dt) || moving;
    if (this.fan.to === 0 || this.depth.x < BACK_ENOUGH)
      moving = step(this.fan, dt) || moving;
    this.paint();
    if (moving) this.raf = requestAnimationFrame(this.frame);
    else if (this.fading === null)
      this.arrived(this.depth.x === 1, this.fan.x > 0);
  };

  private paint(): void {
    const { picture, depth } = this;
    if (picture === null) return;
    const { board, from, back, layer, placed } = picture;
    const d = depth.x;
    const scale = this.scale();
    const settled = d === 1 && depth.to === 1 && this.finger === null;
    if (settled) this.clean();
    else {
      const dx = (back.cx - from.x - from.w / 2) * (1 - d);
      const dy = (back.cy - from.y - from.h / 2) * (1 - d);
      board.style.transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${scale.toFixed(4)})`;
      // One picture while it moves, and drawn at its own size where it stops, so letters stay sharp.
      board.style.willChange =
        depth.x === depth.to && depth.v === 0 && this.finger === null
          ? "auto"
          : "transform";
      board.style.setProperty("--around-lift", clamp(1 - d, 0, 1).toFixed(3));
    }
    layer.style.setProperty(
      "--around-people",
      (1 - smooth(0.3, 0.95, d)).toFixed(3),
    );
    layer.style.setProperty(
      "--around-names",
      (1 - smooth(0, 0.4, d)).toFixed(3),
    );
    // They come out from under the edge of the board, and go back under it.
    const tuck = clamp(d, 0, 1) * 1.05 * back.place;
    const cx = back.cx + (from.x + from.w / 2 - back.cx) * d;
    const cy = back.cy + (from.y + from.h / 2 - back.cy) * d;
    const fan = this.fan;
    const fans = fan.x !== fan.to || fan.v !== 0;
    for (const { key, el, out, colour } of placed) {
      let walk = this.walks.get(key)!.x;
      let at = out - tuck;
      if (colour !== undefined) {
        const { size, after, side } = colour;
        // How far this one is on its own way.
        const way = this.fades
          ? 1
          : clamp(fan.x * (1 + WAVE) - after * WAVE, 0, 1);
        // Along its own edge and never round a corner, where it would show from under the board.
        const edge = Math.floor(walk);
        walk = clamp(
          walk - side * LEAN * (1 - way),
          Math.min(edge, walk),
          Math.max(edge + EDGE, walk),
        );
        at -= size * 1.15 * (1 - way);
        el.style.opacity = this.fades ? clamp(fan.x, 0, 1).toFixed(3) : "1";
        el.style.visibility = way * fan.x === 0 ? "hidden" : "visible";
        el.style.willChange = fans ? "transform, opacity" : "auto";
      }
      const { x, y, turn } = spotAt(walk, from.w * scale, from.h * scale, at);
      el.style.transform = `translate(${(cx + x).toFixed(2)}px, ${(cy + y).toFixed(2)}px)`;
      el.style.setProperty("--around-turn", `${turn.toFixed(2)}deg`);
      el.dataset.edge = String(edgeOf(walk));
    }
  }
}
