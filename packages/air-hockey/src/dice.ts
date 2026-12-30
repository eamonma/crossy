/** Numbers that look like chance and are always the same for one seed: mulberry32. */
export class Dice {
  private state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  /** The seed of what is still to come. */
  get rest(): number {
    return this.state;
  }
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }
  within([least, most]: readonly number[]): number {
    return least! + this.next() * (most! - least!);
  }
}
