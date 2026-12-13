// Story's page scroll: which row (in row units) sits on the line. The page glides to the row the
// replay marks, round 2's glide, lifted out of StoryPage so a test can run it. Pure.

/** How quickly the page closes on its goal, per second. */
const GLIDE = 14;

export class StoryScroll {
  private shown: number | null = null;

  /** The row on the line, or null before the first frame. */
  get row(): number | null {
    return this.shown;
  }

  /** Forget the page's place: a new word lands on its row at once. */
  reset(): void {
    this.shown = null;
  }

  /** One frame toward the marked row; Reduce Motion lands it. */
  frame(marked: number | null, dt: number, reduced: boolean): number {
    const goal = marked ?? 0;
    if (this.shown === null || reduced) this.shown = goal;
    else this.shown += (goal - this.shown) * (1 - Math.exp(-dt * GLIDE));
    return this.shown;
  }
}
