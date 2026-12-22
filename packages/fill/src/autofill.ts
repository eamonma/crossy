// Autofill in slices: the search (search.ts), what it says as it goes, and its endings.
import { isWhole, placeOf, type Grid, type Place } from "./grid";
import { wordAt, type Lexicon } from "./lexicon";
import type { Problem } from "./problem";
import { Search } from "./search";
import { begin, setUp } from "./survey";
import type { TraceChunk, TraceOpen } from "./trace";
import type {
  Clock,
  FilledSquares,
  FillProgress,
  FillRequest,
  FillResult,
  Job,
  Trouble,
} from "./types";

/** Named in the run a puzzle records, so a fill can be explained later. */
export const FILLER = "crossy-fill/1";

const HARDEST = 6;

export interface AutofillRequest extends FillRequest {
  /** Fill these squares only. The entries through them get words; every other must still have one. */
  squares?: readonly number[];
  budgetMs: number;
  seed: number;
  /** Send what it does as it goes (trace.ts). */
  trace?: boolean;
  /** How often to say how far it is. 100 ms by default. */
  everyMs?: number;
}

export class AutofillJob implements Job<FillProgress | FillResult> {
  done = false;
  /** Its own running time. Time spent between slices is not counted. */
  ms = 0;
  readonly search: Search | null;
  readonly grid: Grid;

  private readonly P: Problem;
  private readonly trouble: Trouble | null;
  private readonly wanted: ReadonlySet<number>;
  private readonly entries: number;
  private readonly filledAtStart: number;
  private budget: number;
  private said = 0;
  /** The trace's opening, until it is sent. The words it points at come in the same chunk. */
  private open: TraceOpen | null = null;

  constructor(
    lex: Lexicon,
    private readonly req: AutofillRequest,
    private readonly clock: Clock,
  ) {
    const from = clock();
    const { grid, problem } = setUp(req, lex);
    this.grid = grid;
    this.P = problem;
    this.budget = req.budgetMs;
    const locked = new Set(req.locked);
    this.wanted = new Set(
      (req.squares ?? grid.squares.map((_, i) => i)).filter(
        (i) => grid.squares[i] === "." && !locked.has(i),
      ),
    );
    const only = req.squares
      ? new Set(
          grid.slots
            .filter((s) => s.squares.some((q) => this.wanted.has(q)))
            .map((s) => s.id),
        )
      : undefined;
    const inScope = grid.slots.filter((s) => !only || only.has(s.id));
    this.entries = inScope.length;
    this.filledAtStart = inScope.filter(isWhole).length;
    this.trouble = begin(grid, problem);
    this.search = this.trouble
      ? null
      : new Search(problem, {
          seed: req.seed,
          ...(req.trace ? { trace: true } : {}),
          ...(only ? { only } : {}),
        });
    if (this.search && req.trace) this.open = this.search.opening(grid);
    this.ms = clock() - from;
  }

  private chunk(): { trace?: TraceChunk } {
    if (!this.req.trace || !this.search) return {};
    const open = this.open;
    this.open = null;
    return { trace: { ...(open && { open }), ...this.search.take() } };
  }

  private squaresOf(words: Int32Array): FilledSquares {
    const out = new Map<number, string>();
    this.grid.slots.forEach((s, i) => {
      if (words[i]! < 0) return;
      const w = wordAt(this.P.table(i), words[i]!);
      s.squares.forEach((q, k) => {
        if (this.wanted.has(q)) out.set(q, w[s.offsets[k]!]!);
      });
    });
    return [...out].sort((a, b) => a[0] - b[0]);
  }

  private hardest(): Place[] {
    return (this.search?.hardest(HARDEST) ?? []).map((i) =>
      placeOf(this.grid.slots[i]!),
    );
  }

  private get filled(): number {
    if (!this.search) return this.filledAtStart;
    return Math.max(this.search.best, this.search.settled);
  }

  step(ms: number): (FillProgress | FillResult)[] {
    if (this.done) return [];
    if (!this.search) return this.finish("cannotBeFilled");
    const from = this.clock();
    const end = from + ms;
    const status = this.search.run(() => this.clock() > end);
    this.ms += this.clock() - from;
    if (status === "filled") return this.finish("filled");
    if (status === "none") return this.finish("cannotBeFilled");
    if (this.ms > this.budget) {
      this.search.expire();
      return this.finish("ranOutOfTime");
    }
    if (this.ms - this.said < (this.req.everyMs ?? 100)) return [];
    this.said = this.ms;
    return [
      {
        type: "progress",
        requestId: this.req.requestId,
        filled: this.filled,
        entries: this.entries,
        trying: this.squaresOf(this.search.words()),
        hardest: this.hardest(),
        ms: this.ms,
        ...this.chunk(),
      },
    ];
  }

  private finish(ending: FillResult["ending"]): FillResult[] {
    this.done = true;
    const s = this.search;
    const words =
      ending === "cannotBeFilled" || !s
        ? null
        : ending === "filled"
          ? s.words()
          : (s.bestWords ?? s.words());
    const hardest = this.hardest();
    return [
      {
        type: "result",
        requestId: this.req.requestId,
        ending,
        squares: words ? this.squaresOf(words) : [],
        filled: ending === "filled" ? this.entries : this.filled,
        entries: this.entries,
        trouble:
          ending === "cannotBeFilled"
            ? (this.trouble ?? {
                kind: "tried",
                entry: hardest[0] ?? placeOf(this.grid.slots[0]!),
              })
            : null,
        hardest,
        ms: this.ms,
        ...this.chunk(),
      },
    ];
  }

  stop(): (FillProgress | FillResult)[] {
    return this.done ? [] : this.finish("stopped");
  }

  /** Go on from where it stood, after running out of time or being stopped. False when it is settled. */
  resume(budgetMs: number): boolean {
    const s = this.search;
    if (!s || s.status === "filled" || s.status === "none") return false;
    s.resume();
    this.budget = this.ms + budgetMs;
    this.done = false;
    return true;
  }
}
