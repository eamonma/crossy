// The transient reaction model (ROADMAP Phase 7 Wave 7.3). It lives OUTSIDE the sequenced game
// store on purpose: a reaction is never sequenced, never persisted, and never in a snapshot
// (PROTOCOL.md §6, §9; DESIGN.md D24), so it must not touch reconciled store state, or a
// resync/reconnect would resurrect or clear-and-flash stickers. Sprites here decay on their own
// timers; the store fans an incoming notice in through subscribeReaction and sends a local one out
// through react(), but holds nothing about either. The class speaks plain data, so the tests drive
// it without React or a socket, the same shape as the game store.

/**
 * How long a sticker lives before it decays. Exported so the render layer and the model share one
 * number (Wave 7.3 exit criterion). The server records nothing, so this is purely a client clock.
 */
export const REACTION_DECAY_MS = 5000;

/**
 * Client-side send cap (PROTOCOL.md §9: at most 5/s per client). Capping here means the server
 * never has to drop a well-formed frame; a tap past the cap animates the affordance but sends
 * nothing, so the button never feels dead while the wire stays inside the contract.
 */
const REACTION_MAX_PER_SECOND = 5;

/**
 * One live sticker. `key` is stable for a sprite's whole life: it keys the React node and seeds the
 * sprite's rotation and pile scatter, so a re-render never reshuffles a sticker already on screen.
 * `at` is when it last landed or coalesced (drives decay); `pulse` counts coalesced re-taps so the
 * view can bump scale without stacking a second sprite. `userId` is the sender, kept only to
 * coalesce that sender's repeats (PROTOCOL.md §9), never to gate rendering (receive-any).
 */
export interface ReactionEntry {
  readonly key: string;
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  readonly at: number;
  readonly pulse: number;
  /** Stepped out early to keep a screen under its cap: fading now, gone after `leaveMs`. */
  readonly leaving: boolean;
  /**
   * Every sticker this one stands for since it landed: 1 for a tap, the frames' counts added up
   * through a spam. A layer that shows counts (reduced motion, the replay) badges it above 1.
   */
  readonly total: number;
}

/** How long a sticker stepping out under the cap takes to fade (styles.css --sticker-out-dur). */
export const REACTION_LEAVE_MS = 380;

/**
 * How long a burst's fountain stands (PROTOCOL.md §9 render guidance: it clears the board within
 * about 1.5 s, so a spam never buries the grid). styles.css times the rise to the same number.
 */
export const BURST_MS = 1400;

/** The most particles a burst draws, whatever its count: the count still rides its sticker. */
export const BURST_PARTICLES_EACH = 12;

/**
 * The most particles in flight at once on one screen. Past it the oldest bursts give way, so a
 * room spamming together never piles up nodes faster than they clear.
 */
export const BURST_PARTICLES_MAX = 96;

/**
 * One reaction frame that stood for more than one sticker (PROTOCOL.md §9, the finish spam): a
 * short fountain rising from its square. Its own life (BURST_MS), apart from the sticker it lands
 * beside, which carries the running count.
 */
export interface ReactionBurst {
  readonly key: string;
  readonly emoji: string;
  readonly cell: number;
  /** The stickers the frame stood for. */
  readonly count: number;
  /** The particles it draws: the count, at most BURST_PARTICLES_EACH. */
  readonly particles: number;
  readonly at: number;
}

export interface ReactionModelInit {
  /**
   * Send one reaction to the room. Wired to store.react in the app, a recorder in tests. The
   * store's react() is a pure fan-out (no stored state), keeping reactions off reconciled state.
   */
  send: (emoji: string, cell: number, count?: number) => void;
  /** The local user id, for a sent sticker's echo (the server never echoes one back, §6). */
  selfUserId: () => string | null;
  /** Injected clock so decay and the rate cap are deterministic under fake timers. */
  now?: () => number;
  /** How long a sticker stands. The phone's REACTION_DECAY_MS unless a screen stages it longer. */
  decayMs?: number;
  /**
   * What a sender's repeat folds into: the same emoji on the same cell (`cell`, the phone), or the
   * same emoji anywhere (`emoji`, the TV), where the one sticker moves to the newest cell.
   */
  coalesce?: "cell" | "emoji";
  /** The most stickers standing at once; past it the oldest steps out. Unbounded by default. */
  cap?: number;
  /** How long a sticker stepping out takes to go. */
  leaveMs?: number;
  /**
   * Whether a frame of more than one sticker rises as a fountain (the default), or only counts on
   * its sticker: the replay draws a recorded burst as one sticker with a count (PROTOCOL.md §9).
   */
  bursts?: boolean;
}

export class ReactionModel {
  private readonly sendFrame: (
    emoji: string,
    cell: number,
    count?: number,
  ) => void;
  private readonly getSelfUserId: () => string | null;
  private readonly now: () => number;
  private readonly decayMs: number;
  private readonly coalesce: "cell" | "emoji";
  private readonly cap: number;
  private readonly leaveMs: number;
  private readonly fountains: boolean;

  private entriesValue: ReactionEntry[] = [];
  private burstsValue: ReactionBurst[] = [];
  private version = 0;
  private nextKey = 0;
  // A sliding 1-second window of send timestamps, pruned on each send (the 5/s cap).
  private readonly sendTimes: number[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<() => void>();

  constructor(init: ReactionModelInit) {
    this.sendFrame = init.send;
    this.getSelfUserId = init.selfUserId;
    this.now = init.now ?? (() => Date.now());
    this.decayMs = init.decayMs ?? REACTION_DECAY_MS;
    this.coalesce = init.coalesce ?? "cell";
    this.cap = init.cap ?? Number.POSITIVE_INFINITY;
    this.leaveMs = init.leaveMs ?? REACTION_LEAVE_MS;
    this.fountains = init.bursts ?? true;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  get entries(): readonly ReactionEntry[] {
    return this.entriesValue;
  }

  /** The fountains rising now, oldest first. */
  get bursts(): readonly ReactionBurst[] {
    return this.burstsValue;
  }

  /**
   * Send a reaction anchored at `cell` (PROTOCOL.md §5, §9). Rate-capped at 5/s: past the cap
   * nothing is sent and no sticker lands, so the server never has to drop the frame. Under the cap
   * the frame goes to the room and a local echo sticker appears at once, since the server never
   * echoes a reaction to its own sender (§6). Returns whether it fired, so a caller can still
   * animate the tapped affordance either way without ever feeling a dead button.
   */
  send(emoji: string, cell: number, count = 1): boolean {
    const t = this.now();
    this.pruneWindow(t);
    if (this.sendTimes.length >= REACTION_MAX_PER_SECOND) return false;
    this.sendTimes.push(t);
    // A count rides the frame only above 1 (PROTOCOL.md §9), so a tap's frame is unchanged.
    if (count > 1) this.sendFrame(emoji, cell, count);
    else this.sendFrame(emoji, cell);
    this.land(this.getSelfUserId() ?? "self", emoji, cell, t, count);
    return true;
  }

  /**
   * An incoming reaction notice from another connection (PROTOCOL.md §6). Receive-any: whatever
   * well-formed emoji arrives renders, never filtered against the send set (§9). Inbound notices
   * never count against the local send cap; that cap only governs this client's own sends.
   */
  receive(
    notice: {
      userId: string;
      emoji: string;
      cell: number;
      count?: number;
    },
    /** How long this one stands, when not the model's own: the replay scales it by its speed. */
    lifeMs: number = this.decayMs,
  ): void {
    this.land(
      notice.userId,
      notice.emoji,
      notice.cell,
      this.now(),
      notice.count ?? 1,
      lifeMs,
    );
  }

  private land(
    userId: string,
    emoji: string,
    cell: number,
    at: number,
    count = 1,
    lifeMs: number = this.decayMs,
  ): void {
    if (count > 1 && this.fountains) this.burst(emoji, cell, count, at);
    // Coalesce a sender's repeat of the same emoji (on the same cell, or anywhere when staged for
    // a screen) while it still stands: refresh the life, bump the pulse and take the newest cell
    // instead of stacking a second sprite (PROTOCOL.md §9). One already stepping out is left to go.
    const existing = this.entriesValue.find(
      (e) =>
        !e.leaving &&
        e.userId === userId &&
        e.emoji === emoji &&
        (this.coalesce === "emoji" || e.cell === cell),
    );
    if (existing !== undefined) {
      const refreshed: ReactionEntry = {
        ...existing,
        cell,
        at,
        pulse: existing.pulse + 1,
        total: existing.total + count,
      };
      this.entriesValue = this.entriesValue.map((e) =>
        e.key === existing.key ? refreshed : e,
      );
      this.scheduleExpiry(existing.key, at, lifeMs);
      this.bump();
      return;
    }
    const key = `r${this.nextKey}`;
    this.nextKey += 1;
    this.entriesValue = [
      ...this.entriesValue,
      { key, userId, emoji, cell, at, pulse: 0, leaving: false, total: count },
    ];
    this.scheduleExpiry(key, at, lifeMs);
    this.holdCap();
    this.bump();
  }

  /** A fountain for a frame of more than one sticker, its own life apart from the sticker's. */
  private burst(emoji: string, cell: number, count: number, at: number): void {
    const key = `b${this.nextKey}`;
    this.nextKey += 1;
    const particles = Math.min(count, BURST_PARTICLES_EACH);
    let next = [
      ...this.burstsValue,
      { key, emoji, cell, count, particles, at },
    ];
    // Hold the screen's budget: the oldest bursts give way first.
    let inFlight = next.reduce((n, b) => n + b.particles, 0);
    while (inFlight > BURST_PARTICLES_MAX && next.length > 1) {
      const [oldest, ...rest] = next;
      inFlight -= oldest!.particles;
      this.clearTimer(oldest!.key);
      next = rest;
    }
    this.burstsValue = next;
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        this.burstsValue = this.burstsValue.filter((b) => b.key !== key);
        this.bump();
      }, BURST_MS),
    );
  }

  private clearTimer(key: string): void {
    const timer = this.timers.get(key);
    if (timer !== undefined) clearTimeout(timer);
    this.timers.delete(key);
  }

  /** Past the cap, the oldest standing stickers step out: marked leaving, gone after leaveMs. */
  private holdCap(): void {
    let standing = this.entriesValue.filter((e) => !e.leaving);
    while (standing.length > this.cap) {
      const oldest = standing.reduce((a, b) => (b.at < a.at ? b : a));
      this.entriesValue = this.entriesValue.map((e) =>
        e.key === oldest.key ? { ...e, leaving: true } : e,
      );
      this.scheduleExpiry(oldest.key, this.now(), this.leaveMs);
      standing = standing.filter((e) => e.key !== oldest.key);
    }
  }

  private scheduleExpiry(key: string, at: number, life = this.decayMs): void {
    const prev = this.timers.get(key);
    if (prev !== undefined) clearTimeout(prev);
    const remaining = Math.max(0, at + life - this.now());
    const timer = setTimeout(() => this.expire(key), remaining);
    this.timers.set(key, timer);
  }

  private expire(key: string): void {
    this.timers.delete(key);
    const next = this.entriesValue.filter((e) => e.key !== key);
    if (next.length === this.entriesValue.length) return;
    this.entriesValue = next;
    this.bump();
  }

  private pruneWindow(t: number): void {
    const cutoff = t - 1000;
    while (this.sendTimes.length > 0) {
      const first = this.sendTimes[0];
      if (first === undefined || first > cutoff) break;
      this.sendTimes.shift();
    }
  }

  /** Clear timers on teardown (component unmount, board switch). */
  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.entriesValue = [];
    this.burstsValue = [];
  }

  private bump(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}
