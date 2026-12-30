// The answers of a grid's squares, as every translator reads them (PROTOCOL.md section 12, "A square with
// several right answers"). A document may list several for one square, or write two with a slash, `HOT/COLD`,
// which nobody can type. Each becomes a way for that square to be right (section 10, "Either").
//
// INV-6: the ways are answers. They are on `ServerPuzzle` beside the solution, and nothing tells whoever
// adds a puzzle that it has any.
import { asciiUppercase } from "@crossy/protocol";
import type { EitherAnswers, Solution } from "@crossy/protocol";

/** DESIGN.md section 5, SP5: an answer holds at most 10 characters. */
export const MAX_REBUS_LENGTH = 10;
/** Whether some legal input satisfies an answer, ASCII-uppercased (INV-1, D12). */
export const isEnterable = (answer: string): boolean =>
  /^[A-Z0-9]/.test(answer);

/** More than any puzzle lists. A full board is held against every way after each letter typed. */
const MAX_WAYS = 64;

/** One written answer, or the answers either side of its slashes. A slash alone is what it is. */
function partsOf(written: string): readonly string[] {
  const parts = asciiUppercase(written)
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  return parts.length > 1 ? parts : [asciiUppercase(written)];
}

/** The answers read so far, square by square, in the grid's order. */
export class Answers {
  readonly solution: (Solution | null)[] = [];
  private readonly groups: EitherAnswers[] = [];

  /** The next square is black. */
  block(): void {
    this.solution.push(null);
  }

  /**
   * The next square takes any of these, the document's own answer first and at least one. One that nobody
   * can type is left out. When that is all of them the first stays, for the shared checks to refuse by name.
   */
  square(written: readonly string[]): void {
    const all = written.flatMap(partsOf);
    const usable = all.filter(
      (one) => one.length <= MAX_REBUS_LENGTH && isEnterable(one),
    );
    const ways = [...new Set(usable)].slice(0, MAX_WAYS) as Solution[];
    if (ways.length > 1)
      this.groups.push({
        cells: [this.solution.length],
        ways: ways.map((way) => [way]),
      });
    this.solution.push(ways[0] ?? (all[0] as Solution));
  }

  /** The puzzle's own field, absent when every square has one answer. */
  get either(): { readonly either?: readonly EitherAnswers[] } {
    return this.groups.length === 0 ? {} : { either: this.groups };
  }
}
