// Words that fit one entry, each tried against the rest of the grid.
//
// Two tries. The first carries the word out to every crossing: cheap, and enough to say a word
// doesn't work and where. The second, when `proveMs` is given, looks for a whole fill with the
// word in, which is the only thing that says it works. A word is reported after the first and
// again if the second settles it, so the later report of a word replaces the earlier one.
import { countBits, members } from "./bits";
import { placeOf, samePlace, type Grid, type Place } from "./grid";
import { wordAt, type Lexicon } from "./lexicon";
import { narrow, type Problem } from "./problem";
import { Search } from "./search";
import { begin, explain, setUp, stuckEntry } from "./survey";
import type { Candidate, Clock, FillRequest, Job, Trouble } from "./types";

/** Scores a maker thinks in. Within a band the order is shuffled, so a list is not all A words. */
const BANDS = [90, 75, 60];
const band = (score: number) => BANDS.filter((b) => score >= b).length;

function mix(x: number, salt: number): number {
  let h = Math.imul(x ^ salt, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

export interface CandidatesRequest extends FillRequest {
  entry: Place;
  /** Only words of this pattern, with ? for any letter: "?A???". The entry's length. */
  like?: string;
  /** Stop once this many words have not been ruled out. */
  limit: number;
  /** Look for a whole fill with each word for up to this long. Left out: do not. */
  proveMs?: number;
}

export class CandidatesJob implements Job<Candidate> {
  done = false;
  /** Words that match the entry's letters, and those left once its crossings are considered. */
  readonly total: number;
  readonly remaining: number | null;
  /** Why the grid can't be filled as it stands. Then no word can be judged. */
  readonly trouble: Trouble | null;

  private readonly grid: Grid;
  private readonly P: Problem;
  private readonly slot: number;
  private readonly order: number[];
  private readonly crossLetters: number[];
  private next = 0;
  private kept = 0;
  private tried = 0;
  private readonly toProve: Candidate[] = [];
  private proving: { c: Candidate; search: Search; mark: number } | null = null;
  private proveLeft = 0;

  constructor(
    lex: Lexicon,
    private readonly req: CandidatesRequest,
    private readonly clock: Clock,
  ) {
    const { grid, problem } = setUp(req, lex);
    this.grid = grid;
    this.P = problem;
    this.slot = grid.slots.findIndex((s) => samePlace(s, req.entry));
    if (this.slot < 0) throw new Error("No entry there.");
    const s = grid.slots[this.slot]!;
    const matching = problem.dom[this.slot]!.slice();
    this.total = countBits(matching);
    this.crossLetters = s.cross.map((x) =>
      problem.dom[x.t]!.length ? problem.masks(x.t)[x.q]! : 0,
    );
    this.trouble = begin(grid, problem);
    const from = (this.trouble ? matching : problem.dom[this.slot]!).slice();
    if (req.like !== undefined && this.total)
      narrow(from, problem.table(this.slot), req.like.replaceAll("?", "."));
    this.remaining = this.trouble ? null : countBits(from);
    const salt = mix(
      s.row * 64 + s.col + (s.dir === "across" ? 4096 : 0),
      0x51ed270b,
    );
    const scores = this.total ? problem.table(this.slot).scores : null;
    this.order = members(from).sort(
      (a, b) =>
        band(scores![b]!) - band(scores![a]!) || mix(a, salt) - mix(b, salt),
    );
    this.settle();
  }

  private get listed(): boolean {
    return (
      this.next >= this.order.length ||
      this.kept >= this.req.limit ||
      this.tried >= this.req.limit * 10
    );
  }

  private settle(): void {
    this.done = this.listed && !this.toProve.length && !this.proving;
  }

  private tryWord(id: number): Candidate {
    const P = this.P;
    const i = this.slot;
    const s = this.grid.slots[i]!;
    const t = P.table(i);
    const c: Candidate = {
      word: wordAt(t, id),
      score: t.scores[id]!,
      works: "notSure",
    };
    const fail = (trouble: Trouble) => {
      c.works = "no";
      c.trouble = trouble;
      c.stuck = stuckEntry(trouble);
    };
    for (let k = 0; k < s.cross.length; k++) {
      const x = s.cross[k]!;
      const letter = 1 << t.letters[id * t.L + x.p]!;
      if (this.crossLetters[k]! & letter) continue;
      fail({
        kind: "crossing",
        entries: [placeOf(s), placeOf(this.grid.slots[x.t]!)],
        square: x.square,
        takes: [letter, this.crossLetters[k]!],
      });
      return c;
    }
    if (this.trouble) return c;
    const mark = P.mark;
    P.set(i, id);
    const bad = P.propagate([i]);
    if (bad) fail(explain(this.grid, P, bad));
    else this.sayWhatItLeaves(c);
    P.undo(mark);
    return c;
  }

  private sayWhatItLeaves(c: Candidate): void {
    const P = this.P;
    let least = -1;
    for (const { t } of this.grid.slots[this.slot]!.cross)
      if (!P.whole[t] && (least < 0 || P.count(t) < P.count(least))) least = t;
    if (least < 0) return;
    const words = P.count(least);
    c.leaves = {
      entry: placeOf(this.grid.slots[least]!),
      words,
      only: words === 1 ? wordAt(P.table(least), P.first(least)) : null,
    };
  }

  step(ms: number): Candidate[] {
    const end = this.clock() + ms;
    const out: Candidate[] = [];
    while (!this.done) {
      if (!this.listed) {
        const c = this.tryWord(this.order[this.next++]!);
        this.tried++;
        if (c.works !== "no") {
          this.kept++;
          if (this.req.proveMs && !this.trouble) this.toProve.push(c);
        }
        out.push(c);
      } else this.prove(end, out);
      this.settle();
      if (this.clock() > end) break;
    }
    return out;
  }

  private prove(end: number, out: Candidate[]): void {
    const P = this.P;
    if (!this.proving) {
      const c = this.toProve.shift()!;
      const t = P.table(this.slot);
      const id = this.order.find((x) => wordAt(t, x) === c.word)!;
      const mark = P.mark;
      P.set(this.slot, id);
      P.propagate([this.slot]);
      this.proving = { c, search: new Search(P, { seed: 1 }), mark };
      this.proveLeft = this.req.proveMs!;
    }
    const { c, search, mark } = this.proving;
    const from = this.clock();
    const until = Math.min(end, from + this.proveLeft);
    const status = search.run(() => this.clock() > until);
    this.proveLeft -= this.clock() - from;
    if (status === "running" && this.proveLeft > 0) return;
    if (status === "filled") out.push({ ...c, works: "yes" });
    if (status === "none") {
      const worst = search.hardest(1)[0] ?? this.slot;
      const entry = placeOf(this.grid.slots[worst]!);
      out.push({
        ...c,
        works: "no",
        stuck: entry,
        trouble: { kind: "tried", entry },
      });
    }
    P.undo(mark);
    this.proving = null;
  }

  stop(): Candidate[] {
    this.done = true;
    return [];
  }
}
