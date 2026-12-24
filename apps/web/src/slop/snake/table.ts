// A game of Snake as it is being played: the rules (snake.ts) and the time between two squares. Whoever
// draws it says how much time has gone by, so nothing moves unless somebody is looking.
import type { Mask } from "@crossy/protocol";
import { newSnake, stepSnake, turn } from "./snake";
import type { Dir, Level, Snake } from "./snake";

/** Squares a second. A larger board has longer runs. */
export const paceFor = (size: number): number => (size === 9 ? 5 : 6);

/** What the page around the board needs to know, and when to draw it again. */
export interface Facts {
  /** The first key or swipe has been. */
  readonly moved: boolean;
  /** The longest it has been. */
  readonly best: number;
  readonly food: Snake["food"];
  readonly eaten: number;
  readonly crashes: number;
  /** The squares the last crash cost. */
  readonly lost: readonly number[];
}

export class Table {
  readonly level: Level;
  snake: Snake;
  /** Where every square of it was one step ago. */
  before: readonly number[];
  /** Share of the way to the next square. */
  part = 0;
  frozen = false;
  private moved = false;
  private lost: readonly number[] = [];
  private facts: Facts;
  private readonly listeners = new Set<() => void>();

  constructor(
    mask: Mask,
    private readonly roll: () => number,
  ) {
    this.level = {
      size: mask.length,
      walls: new Set(
        [...mask.join("")].flatMap((c, cell) => (c === "#" ? [cell] : [])),
      ),
    };
    this.snake = newSnake(this.level, roll);
    this.before = this.snake.cells;
    this.facts = this.read();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getSnapshot = (): Facts => this.facts;

  /** Whether time does anything. */
  get goes(): boolean {
    return this.snake.dir !== null && !this.frozen;
  }

  steer(dir: Dir): void {
    if (this.frozen) return;
    const first = this.snake.dir === null;
    this.snake = turn(this.level, this.snake, dir);
    if (!first || this.snake.dir === null) return;
    // The first key is answered at once.
    this.moved = true;
    this.part = 1;
    this.tell();
  }

  /** Somebody would rather begin on another square. Only before the first move. */
  press(cell: number): boolean {
    if (this.moved || this.frozen || this.level.walls.has(cell)) return false;
    this.snake = newSnake(this.level, this.roll, cell);
    this.before = this.snake.cells;
    this.tell();
    return true;
  }

  advance(seconds: number): void {
    if (!this.goes) return;
    this.part += seconds * paceFor(this.level.size);
    while (this.part >= 1) {
      this.part -= 1;
      const was = this.snake;
      this.snake = stepSnake(this.level, was, this.roll);
      const crashed = this.snake.crashes > was.crashes;
      this.before = crashed ? this.snake.cells : was.cells;
      if (crashed) this.lost = this.snake.lost;
      if (crashed || this.snake.eaten > was.eaten || this.snake.best > was.best)
        this.tell();
    }
  }

  /** The puzzle is ready. It answers with the square to start on, or null for somebody who never played. */
  freeze(): number | null {
    this.frozen = true;
    return this.moved ? this.snake.cells[0]! : null;
  }

  private read(): Facts {
    const { best, food, eaten, crashes } = this.snake;
    return { moved: this.moved, best, food, eaten, crashes, lost: this.lost };
  }
  private tell(): void {
    this.facts = this.read();
    for (const listener of this.listeners) listener();
  }
}
