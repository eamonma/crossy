// The endgame's one position: the play on the Metronome clock (clock.ts) and Story on the Steady
// clock (wordStory.ts). A port in spirit of iOS's EndgamePlayer: every frame asks `frame()` once
// and paints the board, the log, the caption, the stamp and the head from that one answer.
//
// The log is addressed in row units: y = 3 is row 3's centre on the line, 3.5 is halfway to row
// 4. A view maps row units to its own pixels. Under a finger, in a glide and at rest the board is
// read off the log (`scrub`): a row's own position on its centre, keystrokes landing evenly
// between rows. During play the board is the clock's own and the log is drawn from it as a feed.
//
// Discrete state (what a React render needs) is a snapshot that changes identity only when one of
// its fields changes; continuous state (the log's place, a caption's fade, the tape's playhead) is
// read per frame by the parts that draw it.
//
// Code that drives the player instead of a person goes through `handle` (playerHandle.ts), and
// hears the person there. The gestures the views call (toggle, step, moveRow, browse, dragTo,
// dragBy, release, openWord and what opens a word, closeWord) each report one touch to it; the
// primitives (play, pause, land, glideTo) and every call through the handle report none.
import type { GridWord, LogRow } from "./logRows";
import { wordKey } from "./logRows";
import type { PlayLog } from "./playLog";
import type { People } from "./people";
import { peopleOf } from "./people";
import type { Puzzle } from "../domain/types";
import type { RosterMember } from "./people";
import type { ClueRef, FinishedRow, WirePick, WireReaction } from "./wire";
import { Feed, TV_NUMBERS, Timeline, easeOut, numbersFor } from "./clock";
import type { CaptionUp, ClockNumbers, Resume, StampUp } from "./clock";
import { litAt, toldAt } from "./live";
import { renderPick } from "./sentences";
import type { RenderedPick } from "./sentences";
import {
  headOf,
  markedRow,
  pause as replayPause,
  play as replayPlay,
  running as replayRunning,
  settle as replaySettle,
  stepOf,
  tapRow,
} from "./goTap";
import type { Replay } from "./goTap";
import { SteadyClock, WordStory, rowAtStep, storyRows } from "./wordStory";
import type { StoryRow } from "./wordStory";
import { pageFrom, pagerOrder } from "./pager";
import { STORY_KEEPS_BAND } from "./seams";
import { toldRows } from "./told";
import { pickWord } from "./wordPick";
import type {
  HandleListener,
  PlayState,
  PlayerHandle,
  Touch,
} from "./playerHandle";

/** What the player plays: the room's grid and people, the keystrokes as a log, the server's
 * finished rows and picks, and every word with its clue prose. */
export interface PlayerRoom {
  readonly puzzle: Puzzle;
  readonly members: readonly RosterMember[];
  readonly log: PlayLog;
  readonly finished: readonly FinishedRow[];
  readonly picks: readonly WirePick[];
  readonly words: GridWord[];
  /** The clue the solve ended on: the band names it until the endgame lights another. */
  readonly initialClue?: ClueRef | null | undefined;
  /** The room's recorded reactions on the play's clock (D34); none for a room without them. */
  readonly reactions?: readonly WireReaction[] | undefined;
}

/** What a click on a square does, and so what hovering it previews: one answer for both. */
export type ClickAction = { kind: "open"; word: GridWord };

/** Sends a reaction through the room's own path (useReactions), anchored to a square. `count` is
 * the finish spam's (PROTOCOL.md §9). Returns whether a frame went out (the model's rate cap). */
export type SendReaction = (
  emoji: string,
  cell: number,
  count?: number,
) => boolean | void;

export const SPEEDS = [0.5, 0.75, 1, 1.5, 2] as const;
export const HOLD_MOST = 4;
/** Travel to a stepped pick (GLIDE), and a pause's glide forward in 0.6 of it. */
export const GLIDE = 0.36;

export interface StoryParts {
  word: GridWord;
  story: WordStory;
  rows: StoryRow[];
  clock: SteadyClock;
  /** Each word keystroke's index in the log. */
  index: number[];
  count: number;
}

export interface StoryState {
  parts: StoryParts;
  replay: Replay;
  /** The square a tap opened it from; it goes when the word closes. */
  tapped: number | null;
}

/** One frame. */
export interface Frame {
  /** The log's place, in row units. */
  y: number;
  /** The board's position, keystrokes landed. */
  pos: number;
  /** The row whose squares are lit, or -1. */
  lit: number;
  /** Every row whose squares are lit: two at a time, the caption's and its partner's. */
  litRows: number[];
  /** The row in full ink. */
  now: number;
  caption: CaptionUp | null;
  stamp: StampUp | null;
  playing: boolean;
  /** At rest on the finish that play itself arrived at (the final hold), not one stepped,
   * scrubbed or landed onto. */
  finish: boolean;
  /** Under a finger: squares change with no fade. */
  instant: boolean;
  /** Forward play: the flash may show. */
  forward: boolean;
  /** The board stands still on a wrong state in play (the party TV's freeze, still.ts). */
  still: boolean;
  /** Wall seconds of play left. */
  left: number;
  placed: number;
  /** Solve-clock seconds at the board. */
  clock: number;
  /** During play, the last caption whose moment has been reached (faded or not); else -1. */
  reached: number;
  /** Story's playhead (with the closing step), when a word is open. */
  head: number;
  step: number;
}

export interface Snapshot {
  playing: boolean;
  now: number;
  lit: number;
  captionIndex: number;
  reached: number;
  stampIndex: number;
  speed: number;
  boosted: boolean;
  placed: number;
  clockSec: number;
  leftSec: number;
  length: number;
  atRestOnFinish: boolean;
  storyKey: string | null;
  storyStep: number;
  storyRow: number | null;
  storyRunning: boolean;
  storyHeld: number | null;
  /** The squares a click would light: the board's pointer or focus square, or a log row. */
  previewCells: number[] | null;
  /** The word the band names, as `${number}${direction}`. */
  band: string | null;
  /** The toolbar clock's seconds, or null for the room's own final time. */
  pill: number | null;
  fan: FanState | null;
  ring: number | null;
}

/** The reaction fan: where it opened, and the square a sticker would land on. */
export interface FanState {
  from: "transport" | "story" | "press" | "keys";
  cell: number;
  /** Client point for a fan opened by a press. */
  x?: number;
  y?: number;
}

type Mode =
  | { kind: "rest"; y: number; finish: boolean }
  | {
      kind: "play";
      tl: Timeline;
      feed: Feed;
      t0: number;
      u0: number;
    }
  | {
      kind: "glide";
      y0: number;
      y1: number;
      p0: number | null;
      t0: number;
      dur: number;
      resume: boolean;
      /** A replay's start: play goes on from this position when the glide lands. */
      from?: number;
    }
  | { kind: "drag"; y: number };

const now = () => performance.now() / 1000;
const EMPTY: ReadonlySet<number> = new Set();

const reducedQuery =
  typeof window !== "undefined"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

export class EndgamePlayer {
  readonly rows: LogRow[];
  readonly positions: number[];
  readonly log: PlayLog;
  readonly wordIndex: Map<string, GridWord>;
  /** Every word a row can open, in the order the log meets them. */
  readonly order: GridWord[];
  readonly dots: Set<number>;
  /** Story's pager order: the clue list's (Across by number, then Down). */
  readonly pager: GridWord[];
  people: People;

  private mode: Mode;
  private chosen = 1;
  private held = false;
  /** The clock's numbers for this screen: a phone's moments stand shorter (`setPhone`). */
  private numbers: ClockNumbers = numbersFor(false);
  private readonly nameOf: (userId: string) => string | null;
  /** The last moment told live, by its key: a render only when the words change. */
  private toldCache: { key: string; pick: RenderedPick } | null = null;
  private tlCache: Timeline | null = null;
  private storyState: StoryState | null = null;
  private storyClock = 0;
  private storyLast = now();
  private resumeOnClose = false;
  private lastPaintStep = -1;
  private frameListeners = new Set<(f: Frame, e: EndgamePlayer) => void>();
  private snapListeners = new Set<() => void>();
  private snap: Snapshot;
  private raf = 0;
  private hoverCells: number[] | null = null;
  private hoverClue: ClueRef | null = null;
  private pointCell: number | null = null;
  private sticky: ClueRef | null;
  private fanState: FanState | null = null;
  private ringCell: number | null = null;
  private lastLitCells: number[] | null = null;
  reducedOverride: boolean | null = null;
  /** The door for code that drives the player (playerHandle.ts). */
  readonly handle: PlayerHandle;
  private handleListeners = new Set<HandleListener>();
  /** The row and state the handle's listeners last heard. */
  private heard: { row: number; state: PlayState } | null = null;
  /** Inside a gesture or a handle call: nested calls report no touch, and a change is told once
   * when the outermost call ends. */
  private depth = 0;
  /** The row a drag last reported. */
  private scrubRow = -1;

  constructor(
    readonly room: PlayerRoom,
    isDark: boolean,
    private readonly send: SendReaction,
  ) {
    this.log = room.log;
    this.people = peopleOf(room.members, isDark);
    const names = new Map(room.members.map((m) => [m.userId, m.name]));
    this.nameOf = (id) => names.get(id) ?? null;
    this.rows = toldRows(
      room.log,
      room.finished,
      room.picks,
      room.words,
      this.nameOf,
    );
    this.positions = new Timeline(this.rows, this.log).positions;
    this.wordIndex = new Map(room.words.map((w) => [wordKey(w), w]));
    const seen = new Set<string>();
    this.order = [];
    for (const row of this.rows)
      if (row.kind === "word")
        for (const w of row.words) {
          const k = wordKey(w.clue);
          const word = this.wordIndex.get(k);
          if (!seen.has(k) && word) {
            seen.add(k);
            this.order.push(word);
          }
        }
    // Words no row finished (an abandoned or odd room) still open from the board.
    for (const w of room.words) if (!seen.has(wordKey(w))) this.order.push(w);
    this.dots = new Set<number>();
    for (const row of this.rows)
      if (row.kind === "pick")
        for (const c of row.pick.pick.cells) this.dots.add(c);
    this.pager = pagerOrder(room.words);
    this.sticky = room.initialClue ?? null;
    this.mode = { kind: "rest", y: this.rows.length - 1, finish: false };
    this.snap = this.makeSnap(this.frame());
    const row = () => this.handleRow();
    const state = () => this.playState();
    this.handle = {
      seek: (r, glide) => this.quietly(() => this.seek(r, glide)),
      play: () => this.quietly(() => this.handlePlay()),
      pause: () => this.quietly(() => this.handlePause()),
      get row() {
        return row();
      },
      get state() {
        return state();
      },
      subscribe: (listener) => {
        if (this.handleListeners.size === 0)
          this.heard = { row: this.handleRow(), state: this.playState() };
        this.handleListeners.add(listener);
        return () => {
          this.handleListeners.delete(listener);
        };
      },
    };
  }

  // ---- Lifecycle ---------------------------------------------------------------------------

  start(): void {
    const loop = () => {
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
  }

  setDark(isDark: boolean): void {
    this.people = peopleOf(this.room.members, isDark);
    this.emitSnap();
  }

  get reduced(): boolean {
    return this.reducedOverride ?? reducedQuery?.matches ?? false;
  }

  onFrame(cb: (f: Frame, e: EndgamePlayer) => void): () => void {
    this.frameListeners.add(cb);
    cb(this.frame(), this);
    return () => this.frameListeners.delete(cb);
  }

  subscribe = (cb: () => void): (() => void) => {
    this.snapListeners.add(cb);
    return () => this.snapListeners.delete(cb);
  };

  getSnapshot = (): Snapshot => this.snap;

  private tick(): void {
    const t = now();
    const dt = Math.min(0.1, t - this.storyLast);
    this.storyLast = t;
    if (this.storyState && replayRunning(this.storyState.replay))
      this.storyClock += dt * this.rate;
    this.settle(t);
    const f = this.frame(t);
    for (const cb of this.frameListeners) cb(f, this);
    this.updateSnap(f);
    this.tellMoved();
  }

  // ---- Speed -------------------------------------------------------------------------------

  /** Play seconds a wall second: the chosen speed, doubled while held, never past 4x. */
  get rate(): number {
    return this.held ? Math.min(HOLD_MOST, this.chosen * 2) : this.chosen;
  }
  get speed(): number {
    return this.chosen;
  }

  private timeline(): Timeline {
    if (!this.tlCache || this.tlCache.speed !== this.rate)
      this.tlCache = new Timeline(this.rows, this.log, this.numbers, this.rate);
    return this.tlCache;
  }

  /** The play from the top at the current rate: where each moment opens and how long it stands. */
  timelineOf(): Timeline {
    return this.timeline();
  }

  /** A phone or not: on a phone a moment is one line under the board, and stands as long as that
   * line takes to read. The play goes on from where it stands. */
  setPhone(phone: boolean): void {
    this.setNumbers(numbersFor(phone));
  }

  /** The party TV's numbers: its board stands still on a wrong state (clock.ts `TV_NUMBERS`). */
  setTv(): void {
    this.setNumbers(TV_NUMBERS);
  }

  private setNumbers(next: ClockNumbers): void {
    if (next.says === this.numbers.says && next.freeze === this.numbers.freeze)
      return;
    this.retime(() => {
      this.numbers = next;
      this.tlCache = null;
    });
  }

  /** The whole play from the top at the current rate, in wall seconds. */
  get length(): number {
    const tl = this.timeline();
    return tl.wall(tl.total);
  }

  private retime(change: () => void): void {
    const t = now();
    if (this.mode.kind === "play") {
      const m = this.mode;
      const u = m.u0 + (t - m.t0) * m.tl.speed;
      const state: Resume = m.tl.state(u);
      change();
      const tl = new Timeline(
        this.rows,
        this.log,
        this.numbers,
        this.rate,
        state,
      );
      this.mode = {
        kind: "play",
        tl,
        feed: new Feed(tl, this.centres(), this.numbers.rowGlide),
        t0: t,
        u0: tl.resumedAt,
      };
    } else change();
    this.emitSnap();
  }

  chooseSpeed(s: number): void {
    this.retime(() => {
      this.chosen = s;
    });
  }

  cycleSpeed(dir = 1): void {
    const i = SPEEDS.findIndex((s) => Math.abs(s - this.chosen) < 1e-9);
    const next =
      dir > 0
        ? (SPEEDS[(i + 1) % SPEEDS.length] as number)
        : (SPEEDS[Math.max(0, i - 1)] as number);
    this.chooseSpeed(next);
  }

  /** A hold: twice the chosen speed while it lasts. Only while something plays. */
  boost(on: boolean): void {
    if (on && !this.playingAnything()) return;
    if (this.held === on) return;
    this.retime(() => {
      this.held = on;
    });
  }

  /** The row a caption index belongs to (the same on every timeline of these rows). */
  timelineCaption(index: number): number | null {
    if (index < 0) return null;
    return this.timeline().captions[index]?.row ?? null;
  }

  snapPlaying(): boolean {
    return this.playingAnything();
  }

  /** The log playing (or gliding to play on, a seek during play), or a word's replay running. */
  playingAnything(): boolean {
    return (
      this.playState() === "playing" ||
      (this.storyState !== null && replayRunning(this.storyState.replay))
    );
  }

  // ---- The log and the board ---------------------------------------------------------------

  private centres(): number[] {
    return this.rows.map((_, i) => i);
  }

  /** The board for a place on the log. */
  scrub(y: number): number {
    const n = this.positions.length;
    if (n === 0) return 0;
    const c = Math.min(n - 1, Math.max(0, y));
    const i = Math.floor(c);
    const f = c - i;
    const a = this.positions[i] as number;
    const b = (this.positions[Math.min(n - 1, i + 1)] ?? a) as number;
    return a + (b - a) * f;
  }

  /** The log's place for a board position: `scrub`'s inverse. */
  unscrub(p: number): number {
    const ps = this.positions;
    for (let i = 0; i < ps.length - 1; i++) {
      const a = ps[i] as number;
      const b = ps[i + 1] as number;
      if (p <= b + 1e-9) {
        if (p <= a) return i;
        return b > a ? i + (p - a) / (b - a) : i + 1;
      }
    }
    return ps.length - 1;
  }

  private rowAhead(p: number): number {
    const i = this.positions.findIndex((q) => q >= p - 1e-9);
    return i < 0 ? this.rows.length - 1 : i;
  }

  litCells(row: number): number[] {
    const r = this.rows[row];
    if (!r) return [];
    if (r.kind === "word") return r.words.flatMap((w) => [...w.cells]);
    if (r.kind === "pick") return [...r.pick.pick.cells];
    return [];
  }

  frame(t: number = now()): Frame {
    const m = this.mode;
    const tl = this.timeline();
    let y: number;
    let pos: number;
    let lit = -1;
    let litRows: number[] | null = null;
    let caption: CaptionUp | null = null;
    let stamp: StampUp | null = null;
    let left = 0;
    let instant = false;
    let forward = false;
    let still = false;
    let reached = -1;
    if (m.kind === "play") {
      const u = Math.min(m.tl.total, m.u0 + (t - m.t0) * m.tl.speed);
      for (let k = m.tl.captions.length - 1; k >= 0; k--)
        if ((m.tl.captions[k] as { at: number }).at <= u + 1e-9) {
          reached = k;
          break;
        }
      y = m.feed.y(u);
      pos = m.tl.pos(u);
      caption = m.tl.caption(u);
      stamp = m.tl.stamp(u);
      lit = m.tl.lit(u);
      litRows = m.tl.litRows(u);
      left = m.tl.wall(m.tl.total - u);
      forward = true;
      still = m.tl.still(u);
    } else if (m.kind === "glide") {
      const f = m.dur > 0 ? Math.min(1, (t - m.t0) / m.dur) : 1;
      const e = easeOut(f);
      y = m.y0 + (m.y1 - m.y0) * e;
      pos =
        m.p0 === null
          ? this.scrub(y)
          : m.p0 + (this.scrub(m.y1) - m.p0) * Math.min(1, f / 0.6);
      left = tl.wall(tl.total - tl.uLast(pos));
    } else {
      y = m.y;
      pos = this.scrub(y);
      instant = m.kind === "drag";
      if (m.kind === "rest") {
        const r = Math.round(y);
        if (Math.abs(r - y) < 0.02) lit = r;
        if (m.finish) {
          const last = tl.captions[tl.captions.length - 1];
          if (last)
            caption = {
              row: last.row,
              index: tl.captions.length - 1,
              age: 99,
              opacity: 1,
              reading: false,
            };
        }
      }
      const atEnd = Math.round(y) >= this.rows.length - 1;
      left = atEnd ? tl.wall(tl.total) : tl.wall(tl.total - tl.uLast(pos));
    }
    const now_ = Math.max(0, Math.min(this.rows.length - 1, Math.round(y)));
    let head = 0;
    let step = 0;
    const st = this.storyState;
    if (st) {
      step = stepOf(st.replay, this.storyClock, st.parts.clock);
      head = headOf(st.replay, this.storyClock, st.parts.clock, st.parts.count);
    }
    return {
      y,
      pos,
      lit,
      litRows: litRows ?? (lit >= 0 ? [lit] : []),
      now: now_,
      caption,
      stamp,
      playing: m.kind === "play",
      finish: m.kind === "rest" && m.finish,
      instant,
      forward,
      still,
      left,
      reached,
      placed: this.log.placed[this.log.indexAt(pos)] ?? 0,
      clock: tl.clock(this.log, pos),
      head,
      step,
    };
  }

  /** The squares to outline on the board now, whether strongly, and whether the rest of the
   * board is veiled. In play the outline is the highlight and nothing is veiled; the veil is for a
   * moment stopped on, and for a word replaying alone (ENDGAME-SURFACE.md 2.8). The party TV's
   * board standing still on a wrong state is a moment stopped on. */
  spotlight(f: Frame): {
    cells: number[] | null;
    strong: boolean;
    veil: boolean;
  } {
    if (this.storyState)
      return {
        cells: [...this.storyState.parts.word.cells],
        strong: true,
        veil: true,
      };
    if (f.litRows.length > 0) {
      const cells = new Set<number>();
      for (const row of f.litRows)
        for (const c of f.playing
          ? this.liveCells(row, f.pos)
          : this.litCells(row))
          cells.add(c);
      return { cells: [...cells], strong: false, veil: !f.playing || f.still };
    }
    return { cells: null, strong: false, veil: false };
  }

  /** Where a row's moment is over: its position, within the log. */
  private closeOf(row: number): number {
    return Math.min(this.positions[row] ?? 0, this.log.count);
  }

  /** A moment's squares as play stands at `pos`: a stretch's grow as they land (live.ts). */
  private liveCells(row: number, pos: number): number[] {
    const r = this.rows[row];
    const l = this.timeline().lives[row];
    if (r?.kind !== "pick" || !l) return this.litCells(row);
    return litAt(r.pick.pick.cells, l, this.closeOf(row), pos);
  }

  /** A pick row's words as play stands at `pos`: while its moment happens, its first sentence
   * counting up; once it is over, what was sent (live.ts `toldAt`). Null for any other row. */
  toldText(row: number, pos: number): RenderedPick | null {
    const r = this.rows[row];
    if (r?.kind !== "pick") return null;
    const l = this.timeline().lives[row];
    if (!l) return r.pick;
    const wire = toldAt(r.pick.pick, l, this.closeOf(row), pos, this.log);
    if (wire === r.pick.pick) return r.pick;
    const key = `${row}:${JSON.stringify(wire.sentences)}`;
    if (this.toldCache?.key === key) return this.toldCache.pick;
    const pick = renderPick(wire, this.nameOf) ?? r.pick;
    this.toldCache = { key, pick };
    return pick;
  }

  private traceCache: { tl: Timeline; keys: Set<number> } | null = null;

  /** The keystrokes, by index, that put a moment's square right again while it is told in this
   * play: the board traces each back in. Empty when nothing plays. */
  traces(): ReadonlySet<number> {
    const m = this.mode;
    if (m.kind !== "play") return EMPTY;
    if (this.traceCache?.tl === m.tl) return this.traceCache.keys;
    const keys = new Set<number>();
    for (const c of m.tl.captions) {
      const l = m.tl.lives[c.row];
      if (!c.live || !l || c.mend === null) continue;
      for (const k of l.mends)
        if (m.tl.uFirst(k + 1) <= c.at + c.light + 1e-9) keys.add(k);
    }
    this.traceCache = { tl: m.tl, keys };
    return keys;
  }

  atRestOnFinish(): boolean {
    return (
      this.mode.kind === "rest" &&
      Math.round(this.mode.y) >= this.rows.length - 1 &&
      this.storyState === null
    );
  }

  private settle(t: number): void {
    const m = this.mode;
    if (m.kind === "play") {
      const u = m.u0 + (t - m.t0) * m.tl.speed;
      if (u >= m.tl.total) {
        this.mode = { kind: "rest", y: this.rows.length - 1, finish: true };
        this.held = false;
        this.tlCache = null;
        this.emitSnap();
      }
    } else if (m.kind === "glide") {
      if (t - m.t0 >= m.dur) {
        this.mode = { kind: "rest", y: m.y1, finish: false };
        const from = m.from;
        if (m.resume && !this.storyState)
          this.quietly(() =>
            from === undefined ? this.play() : this.playFrom(from),
          );
        this.emitSnap();
      }
    }
    const st = this.storyState;
    if (st) {
      const next = replaySettle(
        st.replay,
        this.storyClock,
        st.parts.clock,
        st.parts.count,
      );
      if (next !== st.replay) {
        this.storyState = { ...st, replay: next };
        if (!replayRunning(next)) this.held = false;
        this.emitSnap();
      }
    }
  }

  // ---- The transport -----------------------------------------------------------------------

  /** Play from where the log sits; from the top on the end row. A moment play has passed when
   * it starts is not shown (ENDGAME-SURFACE.md 2.8). `replay`: the person's own press at rest on a
   * moment's row replays that moment from just before its start. */
  play(replay = false): void {
    if (this.storyState) return this.storyToggle();
    if (this.reduced) {
      // Nothing advances by itself under Reduce Motion: step to the next pick instead.
      this.quietly(() => this.step(1, false));
      return;
    }
    const m = this.mode;
    const y = m.kind === "rest" || m.kind === "drag" ? m.y : this.frame().y;
    const row = Math.round(y);
    const onRow = Math.abs(row - y) < 0.02;
    if (onRow && row >= this.rows.length - 1) return this.playFrom(null);
    const start =
      replay && m.kind === "rest" && onRow ? this.replayStart(row) : null;
    if (start === null) return this.playFrom(this.scrub(y));
    // Back to the moment's lead-in, the log and the board together, then on from there.
    this.mode = {
      kind: "glide",
      y0: y,
      y1: this.unscrub(start),
      p0: null,
      t0: now(),
      dur: GLIDE * 0.6,
      resume: true,
      from: start,
    };
    this.emitSnap();
  }

  /** Where a replay of a pick row's moment starts: its lead-in (`playFromSeconds`), and at least
   * one keystroke before it opens. Null for any other row. */
  private replayStart(row: number): number | null {
    const r = this.rows[row];
    const open = this.timeline().openOf(row);
    if (r?.kind !== "pick" || open === null) return null;
    const lead = this.log.toPosition(r.pick.pick.playFromSeconds);
    return Math.max(0, Math.min(lead, open - 1));
  }

  /** Play from position `pos`, or from the top. */
  private playFrom(pos: number | null): void {
    const tl = new Timeline(
      this.rows,
      this.log,
      this.numbers,
      this.rate,
      pos === null ? null : { pos, caption: null, stamp: null },
    );
    this.mode = {
      kind: "play",
      tl,
      feed: new Feed(tl, this.centres(), this.numbers.rowGlide),
      t0: now(),
      u0: pos === null ? 0 : tl.resumedAt,
    };
    this.emitSnap();
  }

  /** Pause: during play the log glides forward onto the row in flight while the board goes on to
   * that row's position. Never back. */
  pause(): void {
    if (this.storyState) return this.storyToggle();
    const t = now();
    const m = this.mode;
    if (m.kind === "glide" && m.resume) {
      // A seek's glide during play: it lands and stays.
      this.mode = { ...m, resume: false };
      return this.emitSnap();
    }
    if (m.kind !== "play") return;
    const f = this.frame(t);
    const target = this.rowAhead(f.pos);
    this.held = false;
    this.mode = {
      kind: "glide",
      y0: f.y,
      y1: target,
      p0: f.pos,
      t0: t,
      dur: this.reduced ? 0 : GLIDE * 0.6,
      resume: false,
    };
    this.emitSnap();
  }

  /** The play button and Space: play or pause the log, or with a word open, its replay. */
  toggle(): void {
    const story = this.storyState !== null;
    this.gesture(
      () => {
        if (this.storyState) return this.storyToggle();
        if (this.playState() === "playing") this.pause();
        else this.play(true);
      },
      () => (story ? null : this.press()),
    );
  }

  /** Where the log is or is going, as a whole row. */
  currentRow(): number {
    const m = this.mode;
    if (m.kind === "glide") return Math.round(m.y1);
    return Math.round(this.frame().y);
  }

  /** Step between picks: a ring through the pick rows and the end row. `travel` glides there. */
  step(dir: number, travel = true): void {
    let stepped = false;
    this.gesture(
      () => {
        stepped = this.stepNow(dir, travel);
      },
      () => (stepped ? this.press() : null),
    );
  }

  private stepNow(dir: number, travel: boolean): boolean {
    if (this.storyState) return false;
    const stops = this.rows
      .map((r, i) => (r.kind === "pick" || r.kind === "end" ? i : -1))
      .filter((i) => i >= 0);
    if (stops.length === 0) return false;
    const at = this.mode.kind === "play" ? this.frame().y : this.currentRow();
    let target: number;
    if (dir > 0)
      target = stops.find((i) => i > at + 0.01) ?? (stops[0] as number);
    else
      target =
        [...stops].reverse().find((i) => i < at - 0.01) ??
        (stops[stops.length - 1] as number);
    this.held = false;
    if (travel && !this.reduced) this.glideTo(target);
    else this.land(target);
    return true;
  }

  land(row: number): void {
    this.mode = {
      kind: "rest",
      y: Math.max(0, Math.min(this.rows.length - 1, row)),
      finish: false,
    };
    this.emitSnap();
  }

  glideTo(row: number, dur = GLIDE, resume = false): void {
    const f = this.frame();
    this.mode = {
      kind: "glide",
      y0: f.y,
      y1: Math.max(0, Math.min(this.rows.length - 1, row)),
      p0: null,
      t0: now(),
      dur: this.reduced ? 0 : dur,
      resume,
    };
    this.emitSnap();
  }

  /** A tap on a sentence or end row glides it under the line; its key lands it at once. */
  browse(row: number, glide: boolean): void {
    this.gesture(
      () => (glide ? this.glideTo(row) : this.land(row)),
      () => ({ kind: "browse", row: this.handleRow() }),
    );
  }

  /** Down and Up (J and K): one row, landing at once. */
  moveRow(dir: number): void {
    const story = this.storyState !== null;
    this.gesture(
      () => {
        if (this.storyState) return;
        this.land(this.currentRow() + dir);
      },
      () => (story ? null : { kind: "browse", row: this.handleRow() }),
    );
  }

  /** A finger or a wheel takes over the log. It is said as it takes hold, on whatever row that is: a room
   * that heard only of the rows it reached would play on over a hand that has reached none. */
  dragTo(y: number): void {
    this.gesture(
      () => {
        if (this.mode.kind !== "drag") this.scrubRow = -1;
        this.held = false;
        this.mode = {
          kind: "drag",
          y: Math.max(-0.4, Math.min(this.rows.length - 0.6, y)),
        };
        this.emitSnap();
      },
      () => {
        const row = this.handleRow();
        if (row === this.scrubRow) return null;
        this.scrubRow = row;
        return { kind: "scrub", row };
      },
    );
  }

  dragBy(dy: number): void {
    this.dragTo(this.frame().y + dy);
  }

  /** Let go: snap to the nearest row, or stand on it at once where the page is there already. */
  release(glide = true): void {
    const m = this.mode;
    if (m.kind !== "drag") return;
    this.gesture(
      () =>
        glide
          ? this.glideTo(Math.round(m.y), 0.18)
          : this.land(Math.round(m.y)),
      () => ({
        kind: "release",
        row: this.handleRow(),
        state: this.playState(),
      }),
    );
  }

  // ---- Words -------------------------------------------------------------------------------

  partsOf(word: GridWord): StoryParts {
    const cells = new Set(word.cells);
    const index: number[] = [];
    this.log.events.forEach((e, i) => {
      if (cells.has(e.cell)) index.push(i);
    });
    const keys = index.map((i) => this.log.events[i]!);
    const k = wordKey(word);
    const finishedRow = this.rows.find(
      (r) => r.kind === "word" && r.words.some((w) => wordKey(w.clue) === k),
    );
    const story = new WordStory(
      keys,
      word.cells,
      finishedRow ? finishedRow.t : null,
    );
    return {
      word,
      story,
      rows: storyRows(story),
      clock: new SteadyClock(story),
      index,
      count: keys.length,
    };
  }

  get story(): StoryState | null {
    return this.storyState;
  }

  /** Open a word with its replay from the top. Play pauses, and resumes on close. */
  openWord(word: GridWord, tapped: number | null = null): void {
    const closed = this.storyState === null;
    this.gesture(
      () => this.openWordNow(word, tapped),
      () => (closed ? { kind: "peekOpen" } : null),
    );
  }

  private openWordNow(word: GridWord, tapped: number | null): void {
    const wasPlaying = this.playState() === "playing";
    if (!this.storyState) this.resumeOnClose = wasPlaying;
    if (this.mode.kind === "play") {
      const f = this.frame();
      this.mode = { kind: "rest", y: this.unscrub(f.pos), finish: false };
    } else if (this.mode.kind === "glide") {
      // A seek's glide lands under the word, and play waits for it to close.
      this.mode = { ...this.mode, resume: false };
    }
    this.held = false;
    this.fanState = null;
    const parts = this.partsOf(word);
    this.storyClock = 0;
    this.lastPaintStep = -1;
    this.storyState = {
      parts,
      tapped,
      replay: this.reduced
        ? { kind: "rest", step: parts.count, held: null }
        : { kind: "word", from: 0, t0: 0 },
    };
    this.emitSnap();
  }

  /** A clue chosen from the clue list: open the word it names, by its clue (a square is two words,
   * and the board-tap rule would choose between them). False when the room holds no such word. */
  openClue(clue: ClueRef): boolean {
    const word = this.wordIndex.get(wordKey(clue));
    if (!word) return false;
    this.openWord(word, null);
    return true;
  }

  /** What a click on `cell` does now: it opens a word by the board-tap rule, play running or not
   * (as on iOS, ENDGAME-SURFACE.md 2.4). `openWord` pauses play and closing the word resumes
   * it; a click never moves play on. Hover and the keyboard's focus square preview exactly this,
   * and a click and Enter carry it out, so a preview can never disagree with a click. */
  actionAt(cell: number): ClickAction | null {
    if (this.room.puzzle.blocks.has(cell)) return null;
    const line = this.rows[this.currentRow()] ?? null;
    const st = this.storyState;
    const word = pickWord(
      cell,
      this.room.words,
      this.rows,
      st ? null : line,
      st ? st.parts.word : null,
      st ? st.tapped : null,
    );
    return word ? { kind: "open", word } : null;
  }

  /** A tap on a square, or Enter on the focus square: what `actionAt` said. */
  tapSquare(cell: number): void {
    const action = this.actionAt(cell);
    if (action === null) return;
    this.openWord(action.word, cell);
  }

  /** The board's pointer or keyboard focus rests on `cell` (null: off the board). */
  point(cell: number | null): void {
    if (this.pointCell === cell) return;
    this.pointCell = cell;
    this.emitSnap();
  }

  /** Enter: the word under the line, or the first clue a pick under the line names. */
  openLine(): void {
    const row = this.rows[this.currentRow()];
    if (!row) return;
    let word: GridWord | undefined;
    if (row.kind === "word")
      word = this.wordIndex.get(wordKey(row.words[0]!.clue));
    else if (row.kind === "pick") {
      const c = row.pick.clues[0];
      if (c) word = this.wordIndex.get(wordKey(c));
    }
    if (word) this.openWord(word);
  }

  closeWord(): void {
    if (!this.storyState) return;
    this.gesture(
      () => {
        this.storyState = null;
        this.held = false;
        this.lastPaintStep = -1;
        if (this.resumeOnClose) {
          this.resumeOnClose = false;
          this.play();
        }
        this.emitSnap();
      },
      () => ({ kind: "peekClose" }),
    );
  }

  /** The previous or next word, in the order the log meets them, as a ring. */
  moveWord(delta: number): void {
    const st = this.storyState;
    if (!st) return;
    const next = pageFrom(this.pager, st.parts.word, delta);
    if (next) {
      const keep = this.resumeOnClose;
      this.openWord(next, null);
      this.resumeOnClose = keep;
    }
  }

  storyToggle(): void {
    const st = this.storyState;
    if (!st) return;
    if (replayRunning(st.replay))
      this.storyState = {
        ...st,
        replay: replayPause(st.replay, this.storyClock, st.parts.clock),
      };
    else if (this.reduced)
      this.storyState = {
        ...st,
        replay: { kind: "rest", step: st.parts.count, held: null },
      };
    else
      this.storyState = {
        ...st,
        replay: replayPlay(st.replay, this.storyClock, st.parts.count),
      };
    this.held = false;
    this.emitSnap();
  }

  /** A tap on a Story row: play that go, pause at its end. */
  storyTapRow(row: number): void {
    const st = this.storyState;
    if (!st) return;
    const replay = tapRow(st.replay, row, this.storyClock, {
      rows: st.parts.rows,
      clock: st.parts.clock,
      count: st.parts.count,
      reduced: this.reduced,
      story: st.parts.story,
    });
    this.storyState = { ...st, replay };
    this.emitSnap();
  }

  /** A thumb on the tape: hold the replay on a step. */
  storyScrub(step: number): void {
    const st = this.storyState;
    if (!st) return;
    this.storyState = {
      ...st,
      replay: {
        kind: "rest",
        step: Math.max(0, Math.min(st.parts.count, step)),
        held: null,
      },
    };
    this.emitSnap();
  }

  /** The keyboard's row tap: the next or previous go plays and holds at its end. */
  storyStepRow(dir: number): void {
    const st = this.storyState;
    if (!st) return;
    const r = st.replay;
    const rows = st.parts.rows;
    const step = stepOf(r, this.storyClock, st.parts.clock);
    const cur =
      r.kind === "go"
        ? r.row
        : r.kind === "rest" && r.held !== null
          ? r.held
          : rowAtStep(rows, st.parts.story, step);
    const target = cur === null ? (dir > 0 ? 0 : -1) : cur + dir;
    if (target < 0) return this.storyScrub(0);
    if (target >= rows.length) return this.storyScrub(st.parts.count);
    this.storyTapRow(target);
  }

  /** Paint the word's squares as the replay stands. Returns the step painted. */
  storyBoard(
    paint: (cell: number, ev: PlayLog["events"][number] | null) => void,
    flash: (cell: number, userId: string) => void,
    step: number,
  ): void {
    const st = this.storyState;
    if (!st) return;
    if (step === this.lastPaintStep) return;
    const { parts } = st;
    const forwardOne = step === this.lastPaintStep + 1;
    for (const cell of parts.word.cells) {
      let ev: PlayLog["events"][number] | null = null;
      for (let k = step - 1; k >= 0; k--) {
        const e = parts.story.keys[k]!;
        if (e.cell === cell) {
          ev = e.value === null ? null : e;
          break;
        }
      }
      paint(cell, ev);
    }
    if (forwardOne && step > 0) {
      const e = parts.story.keys[step - 1]!;
      let before: typeof e | null = null;
      for (let k = step - 2; k >= 0; k--)
        if (parts.story.keys[k]!.cell === e.cell) {
          before = parts.story.keys[k]!;
          break;
        }
      if (
        before &&
        before.value !== null &&
        (e.value === null || before.userId !== e.userId)
      )
        flash(e.cell, e.userId);
    }
    this.lastPaintStep = step;
  }

  invalidateStoryPaint(): void {
    this.lastPaintStep = -1;
  }

  // ---- Hover, reactions --------------------------------------------------------------------

  /** A log row under the pointer: the squares its click would light, and the word it would open. */
  hover(cells: readonly number[] | null, clue: ClueRef | null = null): void {
    this.hoverClue = cells === null ? null : clue;
    const next = cells === null || cells.length === 0 ? null : [...cells];
    const same =
      next === this.hoverCells ||
      (next !== null &&
        this.hoverCells !== null &&
        next.length === this.hoverCells.length &&
        next.every((c, i) => c === this.hoverCells![i]));
    if (same) return;
    this.hoverCells = next;
    this.emitSnap();
  }

  /** Where a sticker lands with no square pressed: the open word (the square it was opened from,
   * or its middle), the word the line lights now, the last it lit, the board's middle word. */
  reactionTarget(): number {
    const st = this.storyState;
    if (st) {
      if (st.tapped !== null) return st.tapped;
      const c = st.parts.word.cells;
      return c[Math.floor((c.length - 1) / 2)] as number;
    }
    const f = this.frame();
    let lit = f.lit >= 0 ? this.litCells(f.lit) : this.lastLitCells;
    // The moment's word (iOS rule 4): the nearest row at or above the line that lights squares.
    if (!lit || lit.length === 0)
      for (
        let i = Math.min(this.currentRow(), this.rows.length - 1);
        i >= 0;
        i--
      ) {
        const cells = this.litCells(i);
        if (cells.length > 0) {
          lit = cells;
          break;
        }
      }
    if (lit && lit.length > 0)
      return lit[Math.floor((lit.length - 1) / 2)] as number;
    const mid = Math.floor((this.room.puzzle.rows * this.room.puzzle.cols) / 2);
    const word =
      this.room.words.find((w) => w.cells.includes(mid)) ?? this.room.words[0];
    return word ? (word.cells[0] as number) : 0;
  }

  openFan(from: FanState["from"], cell?: number, x?: number, y?: number): void {
    const target = cell ?? this.reactionTarget();
    this.fanState = {
      from,
      cell: target,
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
    };
    // While any fan is open, the square it would land on wears the ring (iOS D, B and B'), and
    // a hover's word preview steps aside so the ring reads alone.
    this.ringCell = target;
    this.hoverCells = null;
    this.emitSnap();
  }

  closeFan(): void {
    if (!this.fanState && this.ringCell === null) return;
    this.fanState = null;
    this.ringCell = null;
    this.emitSnap();
  }

  showRing(cell: number | null): void {
    if (this.ringCell === cell) return;
    this.ringCell = cell;
    this.emitSnap();
  }

  /** Send a reaction where the fan, a press or the play aims, close the fan, and return the
   * square it landed on, so a hold can stream the rest of its frames there (`reactAgain`). */
  react(emoji: string, cell?: number): number {
    const target = cell ?? this.fanState?.cell ?? this.reactionTarget();
    this.send(emoji, target);
    this.fanState = null;
    this.ringCell = null;
    this.emitSnap();
    return target;
  }

  /** One more frame of a held reaction on the square its first landed on (the finish spam,
   * PROTOCOL.md §9). Whether it went out: the room's own rate cap may hold it. */
  reactAgain(emoji: string, cell: number, count: number): boolean {
    return this.send(emoji, cell, count) !== false;
  }

  /** At rest or paused, a press on a square may react there. */
  canPress(): boolean {
    return (
      this.playState() !== "playing" &&
      !(this.storyState && replayRunning(this.storyState.replay))
    );
  }

  // ---- The band and the clock ---------------------------------------------------------------

  /** The squares and the word a click would light now: the board's pointer or focus square first,
   * then a log row under the pointer. */
  private preview(): { cells: number[]; clue: ClueRef | null } | null {
    if (this.pointCell !== null && !this.fanState) {
      const a = this.actionAt(this.pointCell);
      return a === null ? null : { cells: [...a.word.cells], clue: a.word };
    }
    if (this.hoverCells && this.playState() !== "playing")
      return { cells: this.hoverCells, clue: this.hoverClue };
    return null;
  }

  /** The word the band names: what a click would open, the open word, the line's word, else the
   * last it named (at first, the clue the solve ended on). */
  private bandNow(f: Frame): ClueRef | null {
    const p = this.preview();
    if (p?.clue) return p.clue;
    if (this.storyState) return this.storyState.parts.word;
    const row = this.rows[f.now];
    if (Math.abs(f.y - f.now) < 0.5) {
      if (row?.kind === "word" && row.words[0]) return row.words[0].clue;
      if (row?.kind === "pick" && row.pick.clues[0]) return row.pick.clues[0];
    }
    return null;
  }

  /** The word the band names, whole (its clue prose and squares). */
  bandWord(): GridWord | null {
    const b = this.snap.band;
    if (b === null) return null;
    return (
      this.room.words.find((w) => `${w.number}${w.direction}` === b) ?? null
    );
  }

  /** The toolbar clock: the time of the keystroke the board stands at, or null on the finished
   * board, where the room's own final time stands. */
  pillSeconds(f: Frame = this.frame()): number | null {
    const st = this.storyState;
    if (st) {
      const keys = st.parts.story.keys;
      const step = stepOf(st.replay, this.storyClock, st.parts.clock);
      const k = keys[Math.max(0, Math.min(keys.length, step) - 1)];
      return k ? Math.floor(k.atSeconds) : null;
    }
    const m = this.mode;
    if (
      m.kind === "rest" &&
      Math.round(m.y) >= this.rows.length - 1 &&
      Math.abs(Math.round(m.y) - m.y) < 0.02
    )
      return null;
    return Math.floor(f.clock);
  }

  // ---- Snapshot ----------------------------------------------------------------------------

  private makeSnap(f: Frame): Snapshot {
    const st = this.storyState;
    const step = st ? stepOf(st.replay, this.storyClock, st.parts.clock) : 0;
    return {
      // What the play button draws: a seek's glide during play still plays on.
      playing: this.playState() === "playing",
      now: f.now,
      lit: f.lit,
      captionIndex: f.caption?.index ?? -1,
      reached: f.reached,
      stampIndex: f.stamp?.index ?? -1,
      speed: this.chosen,
      boosted: this.held,
      placed: f.placed,
      clockSec: Math.floor(f.clock),
      leftSec: Math.ceil(f.left - 1e-6),
      length: Math.ceil(this.length),
      atRestOnFinish: this.atRestOnFinish(),
      storyKey: st ? wordKey(st.parts.word) : null,
      storyStep: step,
      storyRow: st
        ? markedRow(st.replay, step, st.parts.rows, st.parts.story)
        : null,
      storyRunning: st ? replayRunning(st.replay) : false,
      storyHeld: st && st.replay.kind === "rest" ? st.replay.held : null,
      previewCells: this.preview()?.cells ?? null,
      // Story's clue band is an open decision (seams.ts): quiet, it names only what a click
      // would open.
      band:
        st !== null && !STORY_KEEPS_BAND && !this.preview()?.clue
          ? null
          : this.bandKey(f),
      pill: this.pillSeconds(f),
      fan: this.fanState,
      ring: this.ringCell,
    };
  }

  private bandKey(f: Frame): string | null {
    const b = this.bandNow(f);
    if (b !== null) this.sticky = b;
    return this.sticky ? `${this.sticky.number}${this.sticky.direction}` : null;
  }

  private updateSnap(f: Frame): void {
    if (f.lit >= 0) this.lastLitCells = this.litCells(f.lit);
    const next = this.makeSnap(f);
    const prev = this.snap;
    let changed = false;
    for (const k of Object.keys(next) as (keyof Snapshot)[])
      if (
        k === "previewCells"
          ? (next.previewCells ?? []).join() !==
            (prev.previewCells ?? []).join()
          : next[k] !== prev[k]
      ) {
        changed = true;
        break;
      }
    if (changed) {
      this.snap = next;
      for (const cb of this.snapListeners) cb();
    }
  }

  private emitSnap(): void {
    const next = this.makeSnap(this.frame());
    this.snap = next;
    for (const cb of this.snapListeners) cb();
    this.tellMoved();
  }

  // ---- The handle --------------------------------------------------------------------------

  /** `currentRow`, within the log. */
  private handleRow(): number {
    return Math.max(0, Math.min(this.rows.length - 1, this.currentRow()));
  }

  /** Playing, or gliding to a row to play on from (a seek during play). */
  private playState(): PlayState {
    const m = this.mode;
    return m.kind === "play" || (m.kind === "glide" && m.resume)
      ? "playing"
      : "paused";
  }

  private press(): Touch {
    return { kind: "press", row: this.handleRow(), state: this.playState() };
  }

  /** A person's gesture: `act`, then the one touch it makes, if any. Inside another gesture or a
   * handle call it is only `act`. */
  private gesture(act: () => void, touch: () => Touch | null): void {
    if (this.depth > 0) return act();
    this.depth++;
    try {
      act();
    } finally {
      this.depth--;
    }
    // Whose it was goes first. A row that changed is play's own to a listener that has heard of no hand.
    const t = touch();
    if (t) for (const l of [...this.handleListeners]) l(t);
    this.tellMoved();
  }

  /** `act` with no touch, and its row or state change told once at the end. */
  private quietly(act: () => void): void {
    this.depth++;
    try {
      act();
    } finally {
      this.depth--;
    }
    this.tellMoved();
  }

  private tellMoved(): void {
    if (this.depth > 0 || this.handleListeners.size === 0) return;
    const row = this.handleRow();
    const state = this.playState();
    if (this.heard?.row === row && this.heard.state === state) return;
    this.heard = { row, state };
    for (const l of [...this.handleListeners]) l(null);
  }

  /** The handle's seek: see playerHandle.ts. */
  private seek(row: number, glide: boolean): void {
    const target = Math.max(0, Math.min(this.rows.length - 1, Math.round(row)));
    const end = target >= this.rows.length - 1;
    // A word's view holds the log, its play waiting for the view to close: the end row stops it.
    if (end && this.storyState) this.resumeOnClose = false;
    const resume = !end && !this.storyState && this.playState() === "playing";
    if (!resume) this.held = false;
    if (glide && !this.reduced) this.glideTo(target, GLIDE, resume);
    else {
      this.land(target);
      if (resume) this.play();
    }
  }

  private handlePlay(): void {
    if (this.storyState) {
      this.resumeOnClose = true;
      return;
    }
    if (this.playState() === "playing") return;
    this.play();
  }

  private handlePause(): void {
    if (this.storyState) {
      this.resumeOnClose = false;
      return;
    }
    this.pause();
  }
}
