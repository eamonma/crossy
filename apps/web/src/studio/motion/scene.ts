// What the animation shows, as numbers: how dark each square is, how far in each letter has come,
// where each theme entry's letters are. Whoever plays a trace says what changed; time does the
// rest. Every value moves toward where it should be from where it is, so anything may change its
// mind halfway and nothing jumps. No page: paint.ts draws it.
import { colOf, rowOf, UNIT } from "../../grid/units";
import type { Shape } from "../../grid/units";
import type { Placement } from "./buildStory";

/** One letter of a theme entry, on its own square of card. */
export interface Tile {
  readonly entry: number;
  readonly letter: string;
  x: number;
  y: number;
  /** Nought on the grid, one held above it. */
  lift: number;
  alpha: number;
  readonly to: { x: number; y: number; lift: number; alpha: number };
  readonly speed: { x: number; y: number };
  /** Where it goes next, and when it leaves. */
  next: { x: number; y: number; at: number } | null;
}

/** How long a black square takes to come down, and a letter to go from fresh to settled. */
const DROP_MS = 280;
const COOL_MS = 320;
/** The stiffness of a tile's pull to its place, a millisecond. It is there in about half a second. */
const PULL = 0.0105;

const toward = (now: number, to: number, dt: number, ms: number): number =>
  to + (now - to) * Math.exp(-dt / ms);

interface Waiting {
  readonly at: number;
  readonly square: number;
  readonly letter: number;
}

export class Scene {
  now = 0;
  /** By square: the letter's character code, how far in it is, and how fresh. */
  readonly letter: Uint8Array;
  readonly ink: Float32Array;
  readonly fresh: Float32Array;
  /** A word that was put in and came straight out leaves its letters here, faint and brief. */
  readonly ghost: Uint8Array;
  readonly ghostInk: Float32Array;
  /** The light on a square whose entry was just filled. */
  readonly light: Float32Array;
  /** How dark a black square is, and how far it still has to come down. */
  readonly black: Float32Array;
  readonly drop: Float32Array;
  readonly tiles: Tile[] = [];
  /** The maker's own letters, where the scene draws them too. */
  own: ReadonlyMap<number, string> = new Map();
  /** The grid's numbers, once it has a shape to number, and how far in they are. */
  numbers: ReadonlyMap<number, number> = new Map();
  numbersInk = 0;
  /** A word shown failing: its letters, the entry it left with no words, and where they cross. They
   * stay until the next thing happens. */
  readonly wrong: Uint8Array;
  readonly wrongInk: Float32Array;
  readonly dead: Float32Array;
  readonly cross: Float32Array;
  /** The heat map: how few words fit, nought to one, and how often a crossing failed there. */
  readonly heat: Float32Array;
  readonly heatTo: Float32Array;
  readonly failures: Float32Array;
  private readonly wrongTo: Float32Array;
  private readonly deadTo: Float32Array;
  private readonly crossTo: Float32Array;
  private later: { at: number; run: () => void }[] = [];
  private readonly blackTo: Float32Array;
  /** Black squares that were there all along. Nothing that is tried changes them. */
  private readonly standing = new Set<number>();
  private readonly wanted: Uint8Array;
  private waiting: Waiting[] = [];

  constructor(readonly shape: Shape) {
    const n = shape.cols * shape.rows;
    this.letter = new Uint8Array(n);
    this.ink = new Float32Array(n);
    this.fresh = new Float32Array(n);
    this.ghost = new Uint8Array(n);
    this.ghostInk = new Float32Array(n);
    this.light = new Float32Array(n);
    this.black = new Float32Array(n);
    this.blackTo = new Float32Array(n);
    this.drop = new Float32Array(n);
    this.wanted = new Uint8Array(n);
    this.wrong = new Uint8Array(n);
    this.wrongInk = new Float32Array(n);
    this.wrongTo = new Float32Array(n);
    this.dead = new Float32Array(n);
    this.deadTo = new Float32Array(n);
    this.cross = new Float32Array(n);
    this.crossTo = new Float32Array(n);
    this.heat = new Float32Array(n);
    this.heatTo = new Float32Array(n);
    this.failures = new Float32Array(n);
  }

  /** Do something a little later, unless `forget` comes first. */
  after(ms: number, run: () => void): void {
    this.later.push({ at: this.now + ms, run });
  }
  forget(): void {
    this.later = [];
  }

  /** Take every letter out, or put these in, with no movement. */
  setLetters(letters: Iterable<readonly [number, string]>): void {
    this.waiting = [];
    this.wanted.fill(0);
    this.letter.fill(0);
    this.ink.fill(0);
    this.fresh.fill(0);
    for (const [square, letter] of letters) {
      this.wanted[square] = this.letter[square] = letter.charCodeAt(0);
      this.ink[square] = 1;
    }
  }

  /** Show a word that leaves a crossing entry with nothing. */
  fail(
    squares: readonly number[],
    word: string,
    crossing: readonly number[],
    square: number,
  ): void {
    squares.forEach((q, i) => {
      if (this.wanted[q] !== 0 || this.own.has(q)) return;
      this.wrong[q] = word.charCodeAt(i);
      this.wrongTo[q] = 1;
    });
    for (const q of crossing) this.deadTo[q] = 1;
    if (square >= 0) this.crossTo[square] = 1;
  }
  /** The next thing happened. */
  moveOn(): void {
    this.wrongTo.fill(0);
    this.deadTo.fill(0);
    this.crossTo.fill(0);
  }

  /** Put a letter in, or take it out with "". The last word on a square wins. */
  write(square: number, letter: string, delay = 0): void {
    const code = letter === "" ? 0 : letter.charCodeAt(0);
    if (delay > 0) {
      this.waiting.push({ at: this.now + delay, square, letter: code });
      return;
    }
    this.waiting = this.waiting.filter((w) => w.square !== square);
    this.set(square, code);
  }
  private set(square: number, code: number): void {
    this.wanted[square] = code;
    if (code === 0 || code === this.letter[square]) return;
    // A letter over another starts again, but not from nothing: a square that keeps changing
    // stays faint and does not flash.
    this.ink[square]! *= this.letter[square] === 0 ? 1 : 0.35;
    this.letter[square] = code;
    this.fresh[square] = 1;
  }

  /** A word that did not last: its letters show for a moment in the squares that are empty. */
  whisper(squares: readonly number[], word: string, strength: number): void {
    squares.forEach((square, i) => {
      if (this.wanted[square] !== 0) return;
      this.ghost[square] = word.charCodeAt(i);
      this.ghostInk[square] = Math.max(this.ghostInk[square]!, strength);
    });
  }

  shine(squares: readonly number[], strength: number): void {
    for (const q of squares) this.light[q] = Math.max(this.light[q]!, strength);
  }

  /** `strength`: less than one for a black square only being tried. */
  blacken(squares: readonly number[], strength: number, falls: boolean): void {
    for (const q of squares) {
      if (this.standing.has(q)) continue;
      this.blackTo[q] = strength;
      if (falls) this.drop[q] = 1;
    }
  }
  clear(squares: readonly number[]): void {
    for (const q of squares) this.blackTo[q] = 0;
  }
  clearBlack(): void {
    this.blackTo.fill(0);
    this.setBlack(this.standing);
  }
  /** A black square that was there all along, and is no suggestion of this run's. */
  stands(square: number): boolean {
    return this.standing.has(square);
  }
  /** Black squares that were there all along. */
  setBlack(squares: Iterable<number>): void {
    for (const q of squares) {
      this.black[q] = this.blackTo[q] = 1;
      this.standing.add(q);
    }
  }

  /** The theme entries, held above the grid, a line each, before any has a place. */
  lineUp(entries: readonly string[]): void {
    const { cols, rows } = this.shape;
    const gap = Math.max(
      1,
      Math.min(2, Math.floor((rows - 1) / entries.length)),
    );
    const top = (rows - 1 - (entries.length - 1) * gap) / 2;
    entries.forEach((word, entry) => {
      const left = (cols - word.length) / 2;
      [...word].forEach((letter, i) => {
        const x = (left + i) * UNIT;
        const y = (top + entry * gap) * UNIT;
        this.tiles.push({
          entry,
          letter,
          x,
          y: y + 10,
          lift: 1,
          alpha: 0,
          to: { x, y: y + 10, lift: 1, alpha: 0 },
          speed: { x: 0, y: 0 },
          next: { x, y, at: this.now + entry * 90 + i * 16 },
        });
      });
    });
  }

  /** Send a theme entry to its place, a letter after another. It `lands` when the place is its own;
   * one it is only trying, it is held over. */
  send(
    entry: number,
    { square, dir }: Placement,
    { delay = 0, lands }: { delay?: number; lands: boolean },
  ): void {
    const step = dir === "across" ? 1 : this.shape.cols;
    this.tiles
      .filter((tile) => tile.entry === entry)
      .forEach((tile, i) => {
        const at = square + i * step;
        const x = colOf(this.shape, at) * UNIT;
        const y = rowOf(this.shape, at) * UNIT;
        tile.to.lift = lands ? 0 : 1;
        if (tile.next === null && tile.to.x === x && tile.to.y === y) return;
        tile.next = { x, y, at: this.now + delay + i * 14 };
      });
  }

  /** Set the tiles down where they are going, or take them off the grid. */
  release(): void {
    for (const tile of this.tiles) {
      tile.next = null;
      tile.to.alpha = 0;
    }
  }

  /** True once nothing is left to move or to fade. */
  get still(): boolean {
    return (
      this.waiting.length === 0 &&
      this.later.length === 0 &&
      this.light.every((l) => l < 0.08) &&
      this.tiles.every((t) => t.next === null && t.lift < 0.02)
    );
  }

  step(dt: number): void {
    this.now += dt;
    if (this.later.some(({ at }) => at <= this.now)) {
      const due = this.later.filter(({ at }) => at <= this.now);
      this.later = this.later.filter(({ at }) => at > this.now);
      for (const { run } of due) run();
    }
    if (this.waiting.length > 0) {
      const due = this.waiting.filter((w) => w.at <= this.now);
      if (due.length > 0) {
        this.waiting = this.waiting.filter((w) => w.at > this.now);
        for (const { square, letter } of due) this.set(square, letter);
      }
    }
    for (let q = 0; q < this.letter.length; q++) {
      const here = this.wanted[q] !== 0;
      this.ink[q] = toward(this.ink[q]!, here ? 1 : 0, dt, here ? 60 : 110);
      if (!here && this.ink[q]! < 0.01) this.letter[q] = 0;
      this.fresh[q] = toward(this.fresh[q]!, 0, dt, COOL_MS);
      this.light[q] = toward(this.light[q]!, 0, dt, COOL_MS);
      this.ghostInk[q] = toward(this.ghostInk[q]!, 0, dt, 120);
      this.black[q] = toward(this.black[q]!, this.blackTo[q]!, dt, 70);
      this.wrongInk[q] = toward(this.wrongInk[q]!, this.wrongTo[q]!, dt, 60);
      this.dead[q] = toward(this.dead[q]!, this.deadTo[q]!, dt, 90);
      this.cross[q] = toward(this.cross[q]!, this.crossTo[q]!, dt, 60);
      this.heat[q] = toward(this.heat[q]!, this.heatTo[q]!, dt, 160);
      this.drop[q] = Math.max(0, this.drop[q]! - dt / DROP_MS);
    }
    if (this.numbers.size > 0)
      this.numbersInk = toward(this.numbersInk, 1, dt, 260);
    for (const tile of this.tiles) this.move(tile, dt);
  }

  private move(tile: Tile, dt: number): void {
    const { to, speed } = tile;
    if (tile.next !== null && tile.next.at <= this.now) {
      to.x = tile.next.x;
      to.y = tile.next.y;
      to.alpha = 1;
      tile.next = null;
    }
    for (const axis of ["x", "y"] as const) {
      // A spring that never passes its place, worked out for the whole step at once.
      const away = tile[axis] - to[axis];
      const pull = (speed[axis] + PULL * away) * dt;
      const left = Math.exp(-PULL * dt);
      tile[axis] = to[axis] + (away + pull) * left;
      speed[axis] = (speed[axis] - PULL * pull) * left;
    }
    const near = Math.hypot(tile.x - to.x, tile.y - to.y) < UNIT / 5;
    const up = tile.next !== null || !near ? 1 : to.lift;
    tile.lift = toward(tile.lift, up, dt, up > tile.lift ? 60 : 90);
    tile.alpha = toward(tile.alpha, to.alpha, dt, 90);
  }
}
