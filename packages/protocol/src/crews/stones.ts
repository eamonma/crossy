// Where a crew's solved puzzles lie as stones of their own size (PROTOCOL.md section 12d, "Puzzles laid
// out"): a square of a crossword is one unit, the same for every puzzle, so a mini is a small stone and a
// Sunday a large one. Pinned by vectors/crews/stones.json; the rule and its reasons are in the README there.
//
// Whole numbers throughout, so the same puzzles make the same floor wherever this runs. A stone's place
// follows from those solved before it, so one that is added or taken out moves none of them.
import { hash } from "./hash";
import { inOrderSolved } from "./tiles";
import type { TilePlace } from "./tiles";

export interface StoneSize {
  readonly cols: number;
  readonly rows: number;
}
/** `x` and `y` are its top left square. The middle of the table's own square is 0, 0. */
export interface Stone extends TilePlace, StoneSize {}

/** The table keeps the squares this far from its middle, and so many of them. */
const TABLE = 11;
const TABLE_AREA = 377;
/** How far out from a side it is looked for something, and from how far the table touches. */
const LOOKS = 6;
const TABLE_TOUCHES = 4;
/** What the parts of a score are worth, in hundredths of a square. */
const TOUCH = 900;
const WASTE = 800;
const IN_LINE = 150;
const BALANCE = 60;
const OWN = 100;

const NOTHING = 0;
const STONE = 1;
const THE_TABLE = 2;

/** The whole part of a square root. */
function root(n: number): number {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r -= 1;
  while ((r + 1) * (r + 1) <= n) r += 1;
  return r;
}

/** The ground as squares: what is taken, and by what. */
class Ground {
  private half = 0;
  private wide = 0;
  private squares = new Uint8Array(0);
  /** Which places the stone being laid has been tried at. */
  private tried = new Uint8Array(0);
  private area = TABLE_AREA;
  private momentX = 0;
  private momentY = 0;
  private readonly stones: Stone[] = [];
  /** Those with room beside them for anything at all. The rest are never looked round again. */
  private open: Stone[] = [];
  /** Sizes there is no place for by the table, so none for anything as large either. */
  private readonly tooLarge: StoneSize[] = [];

  /** The crew's part of every place's own number. */
  private readonly own: number;

  constructor(crewId: string, laid: readonly Stone[]) {
    this.own = hash(`${crewId}:`);
    this.reach(64);
    for (const stone of laid) this.lay(stone);
  }

  /** Room for this many squares out from the middle. */
  private reach(half: number): void {
    if (half <= this.half) return;
    this.half = Math.max(half, this.half * 2);
    this.wide = 2 * this.half + 1;
    this.squares = new Uint8Array(this.wide * this.wide);
    this.tried = new Uint8Array(this.wide * this.wide);
    for (let y = -TABLE; y <= TABLE; y += 1)
      for (let x = -TABLE; x <= TABLE; x += 1)
        if (x * x + y * y <= TABLE * TABLE)
          this.squares[this.at(x, y)] = THE_TABLE;
    for (const stone of this.stones) this.fill(stone);
  }
  private at(x: number, y: number): number {
    return (y + this.half) * this.wide + x + this.half;
  }
  private fill({ x, y, cols, rows }: Stone): void {
    for (let j = y; j < y + rows; j += 1)
      this.squares.fill(STONE, this.at(x, j), this.at(x + cols, j));
  }

  lay(stone: Stone): void {
    const { x, y, cols, rows } = stone;
    const far = Math.max(-x, -y, x + cols, y + rows);
    this.reach(far + LOOKS);
    this.fill(stone);
    this.stones.push(stone);
    this.open.push(stone);
    const area = cols * rows;
    this.area += area;
    this.momentX += area * (2 * x + cols - 1);
    this.momentY += area * (2 * y + rows - 1);
  }

  next({ cols, rows }: StoneSize): TilePlace {
    if (this.stones.length === 0)
      return { x: -Math.floor(cols / 2), y: TABLE + 1 };
    // Every place looked at is within a stone's length of something that is there.
    const far = this.stones.reduce(
      (most, s) => Math.max(most, -s.x, -s.y, s.x + s.cols, s.y + s.rows),
      TABLE,
    );
    this.reach(far + Math.max(cols, rows) + LOOKS + 3);
    this.tried.fill(0);
    const size = { cols, rows };
    let best: TilePlace | null = null;
    let least = Infinity;
    /** False only where the stone does not fit. */
    const look = (x: number, y: number): boolean => {
      const at = this.at(x, y);
      if (this.tried[at] === 1) return true;
      this.tried[at] = 1;
      // Nothing else in a score takes more off it than lying close and in line.
      const off = this.farOff(x, y, size);
      if (off - TOUCH - 2 * IN_LINE > least) return true;
      if (!this.fits(x, y, size)) return false;
      const score = this.score(x, y, size, off, least);
      if (score === null || score > least) return true;
      if (
        score < least ||
        best === null ||
        y < best.y ||
        (y === best.y && x < best.x)
      )
        best = { x, y };
      least = score;
      return true;
    };
    // A place that touches is one empty square from a stone's side, or close to the table.
    this.open = this.open.filter((stone) => this.hasRoom(stone));
    for (const s of this.open) {
      for (let y = s.y - rows + 1; y < s.y + s.rows; y += 1) {
        look(s.x + s.cols + 1, y);
        look(s.x - cols - 1, y);
      }
      for (let x = s.x - cols + 1; x < s.x + s.cols; x += 1) {
        look(x, s.y + s.rows + 1);
        look(x, s.y - rows - 1);
      }
    }
    if (!this.tooLarge.some((s) => s.cols <= cols && s.rows <= rows)) {
      const reach = TABLE + TABLE_TOUCHES;
      let room = false;
      for (let y = -reach - rows; y <= reach; y += 1)
        for (let x = -reach - cols; x <= reach; x += 1)
          room = look(x, y) || room;
      if (!room) this.tooLarge.push(size);
    }
    return best!;
  }

  /** Whether anything could lie one empty square from it: three squares in a row are free somewhere. */
  private hasRoom({ x, y, cols, rows }: Stone): boolean {
    const free = (from: number, step: number): boolean =>
      this.squares[from + step] === NOTHING &&
      this.squares[from + 2 * step] === NOTHING &&
      this.squares[from + 3 * step] === NOTHING;
    for (let i = x; i < x + cols; i += 1)
      if (
        free(this.at(i, y), -this.wide) ||
        free(this.at(i, y + rows - 1), this.wide)
      )
        return true;
    for (let j = y; j < y + rows; j += 1)
      if (free(this.at(x, j), -1) || free(this.at(x + cols - 1, j), 1))
        return true;
    return false;
  }

  /** How far off it is, up and down counting for less. */
  private farOff(x: number, y: number, { cols, rows }: StoneSize): number {
    const [cx, cy] = [2 * x + cols - 1, 2 * y + rows - 1];
    return root(1250 * (2 * cx * cx + cy * cy));
  }

  /** Off the table, and with an empty square between it and every stone. */
  private fits(x: number, y: number, { cols, rows }: StoneSize): boolean {
    const { squares } = this;
    // Its corners first, since most places looked at are in the middle of what is there.
    for (const j of [y - 1, y + rows, y + (rows >> 1)])
      for (const i of [x - 1, x + cols, x + (cols >> 1)])
        if (squares[this.at(i, j)] === STONE) return false;
    for (let j = y - 1; j <= y + rows; j += 1) {
      const row = this.at(x, j);
      const beside = j < y || j === y + rows;
      for (let i = -1; i <= cols; i += 1) {
        const taken = squares[row + i];
        if (taken === NOTHING) continue;
        if (taken === STONE || !(beside || i < 0 || i === cols)) return false;
      }
    }
    return true;
  }

  /** Null for a place that touches nothing, and for one that is already worse than `least`. */
  private score(
    x: number,
    y: number,
    { cols, rows }: StoneSize,
    off: number,
    least: number,
  ): number | null {
    const { squares, wide } = this;
    let touch = 0;
    let waste = 0;
    const look = (from: number, step: number): void => {
      for (let k = 1; k <= LOOKS; k += 1) {
        const taken = squares[from + k * step];
        if (taken === NOTHING) continue;
        if (taken === THE_TABLE) touch += k <= TABLE_TOUCHES ? 1 : 0;
        else if (k === 2) touch += 1;
        else waste += k - 2;
        return;
      }
    };
    for (let i = x; i < x + cols; i += 1) {
      look(this.at(i, y), -wide);
      look(this.at(i, y + rows - 1), wide);
    }
    for (let j = y; j < y + rows; j += 1) {
      look(this.at(x, j), -1);
      look(this.at(x + cols - 1, j), 1);
    }
    if (touch === 0) return null;
    const around = 2 * (cols + rows);
    const area = cols * rows;
    const all = this.area + area;
    const bx = Math.trunc(
      (BALANCE * (this.momentX + area * (2 * x + cols - 1))) / all,
    );
    const by = Math.trunc(
      (BALANCE * (this.momentY + area * (2 * y + rows - 1))) / all,
    );
    const score =
      off -
      Math.floor((TOUCH * touch) / around) +
      Math.floor((WASTE * waste) / around) +
      root(bx * bx + by * by);
    if (score - 2 * IN_LINE > least) return null;
    return (
      score -
      this.inLine(x, y, cols, rows) +
      (hash(`${x},${y}`, this.own) % OWN)
    );
  }

  private inLine(x: number, y: number, cols: number, rows: number): number {
    let [across, down] = [0, 0];
    for (const s of this.stones) {
      if (
        x > s.x + s.cols + 1 ||
        s.x > x + cols + 1 ||
        y > s.y + s.rows + 1 ||
        s.y > y + rows + 1
      )
        continue;
      if (s.x === x || s.x + s.cols === x + cols) across = IN_LINE;
      if (s.y === y || s.y + s.rows === y + rows) down = IN_LINE;
    }
    return across + down;
  }
}

/** Where a crew's next puzzle lies. The stones there are may be in any order. */
export const nextStone = (
  crewId: string,
  laid: readonly Stone[],
  size: StoneSize,
): TilePlace => new Ground(crewId, laid).next(size);

/** The same for several, one after another. Only the new ones are answered. */
export function layStones(
  crewId: string,
  laid: readonly Stone[],
  sizes: readonly StoneSize[],
): Stone[] {
  const ground = new Ground(crewId, laid);
  return sizes.map(({ cols, rows }) => {
    const stone = { ...ground.next({ cols, rows }), cols, rows };
    ground.lay(stone);
    return stone;
  });
}

/**
 * A crew's whole floor: its solved puzzles in the order they were solved, each where it lies. `known` is a floor
 * laid by this rule before, and is not worked out again as far as it has the same puzzles.
 */
export function layAsSolved<
  T extends {
    readonly gameId: string;
    readonly completedAt: string;
    readonly size: StoneSize;
  },
>(
  crewId: string,
  solved: readonly T[],
  known: readonly { readonly gameId: string; readonly stone: TilePlace }[] = [],
): readonly (T & { readonly stone: TilePlace })[] {
  const all = inOrderSolved(solved);
  const from = all.findIndex((one, i) => one.gameId !== known[i]?.gameId);
  const same = known.slice(0, from === -1 ? all.length : from);
  const laid = same.map(({ stone }, i) => ({
    x: stone.x,
    y: stone.y,
    ...all[i]!.size,
  }));
  const rest = all.slice(same.length).map((one) => one.size);
  return [...laid, ...layStones(crewId, laid, rest)].map(({ x, y }, i) => ({
    ...all[i]!,
    stone: { x, y },
  }));
}
