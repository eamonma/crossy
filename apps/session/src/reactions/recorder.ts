// The game's reaction log, shaped at the source (PROTOCOL.md §9; DESIGN.md D34;
// vectors/reactions/record.json). The actor holds one recorder and feeds it every reaction it
// relays. The recorder decides what is kept and coalesces it, and the actor takes the closed
// records to write. Pure: times arrive as data (epoch ms), no clock, no IO.
//
// Shaping is the whole storage story. Unshaped, eight people spamming the finish for a minute
// would write ten times a game's letters. So the recorder keeps only reactions inside the window
// and outside the room's playback, folds one person's taps on one square within a second into one
// record with a count, and caps the records a game and a person may hold.

import { REACTION_RECORD_WINDOW_MS } from "@crossy/protocol";

/** How long after completion reactions are still recorded: ten minutes (§9), the wire's number. */
export const REACTION_WINDOW_MS = REACTION_RECORD_WINDOW_MS;

/** How long a record stays open to taps that join it: one second from its first (§9). */
export const REACTION_BUCKET_MS = 1000;

/** The caps on records (§9): per game, and per person in one game. */
export interface RecordLimits {
  readonly gameRows: number;
  readonly personRows: number;
}

/** The shipped caps. A case in the vectors may carry smaller ones. */
export const REACTION_LIMITS: RecordLimits = {
  gameRows: 2000,
  personRows: 300,
};

/** One relayed reaction, and one record: the record is its first reaction with the counts added. */
export interface ReactionInput {
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  /** The stickers it stands for, 1 to 20 (`reactionRelay`). */
  readonly count: number;
  /** The last `seq` the game had applied when it was relayed. */
  readonly afterSeq: number;
  /** The server clock, epoch milliseconds. */
  readonly at: number;
}

/** What the recorder needs to know about the room when a reaction arrives. */
export interface RoomFacts {
  readonly status: "ongoing" | "completed" | "abandoned";
  /** Epoch milliseconds; null unless completed. */
  readonly completedAt: number | null;
  /** Whether `board.playback.state` is `playing`. */
  readonly playing: boolean;
}

/** The records a game already holds, read on hydrate, so the caps hold across passivation. */
export interface RecordedCounts {
  readonly rows: number;
  readonly byUser: Readonly<Record<string, number>>;
}

interface OpenRecord {
  readonly userId: string;
  readonly emoji: string;
  readonly cell: number;
  count: number;
  readonly afterSeq: number;
  readonly at: number;
}

/** Whether a reaction at `at` in a room like this is recorded at all: the window and playback. */
function inWindow(at: number, room: RoomFacts): boolean {
  if (room.playing) return false;
  if (room.status === "ongoing") return true;
  if (room.status === "completed" && room.completedAt !== null) {
    return at < room.completedAt + REACTION_WINDOW_MS;
  }
  return false;
}

function keyOf(r: ReactionInput): string {
  // JSON keeps the parts apart whatever an emoji or a user id holds.
  return JSON.stringify([r.userId, r.emoji, r.cell, r.afterSeq]);
}

export class ReactionRecorder {
  /** Open records in the order they opened. */
  private open: OpenRecord[] = [];
  /** The latest open record per key: the only one a new reaction can join. */
  private readonly latest = new Map<string, OpenRecord>();
  private gameRows: number;
  private readonly personRows = new Map<string, number>();

  constructor(
    private readonly limits: RecordLimits = REACTION_LIMITS,
    recorded?: RecordedCounts,
  ) {
    this.gameRows = recorded?.rows ?? 0;
    for (const [userId, n] of Object.entries(recorded?.byUser ?? {})) {
      this.personRows.set(userId, n);
    }
  }

  /** Open records not yet taken. */
  get openCount(): number {
    return this.open.length;
  }

  /**
   * Offer one relayed reaction. Returns whether it was recorded: joined to an open record, or
   * opened a new one. A reaction outside the window, during the room's playback, or that would
   * open a record past a cap is not recorded.
   */
  react(input: ReactionInput, room: RoomFacts): boolean {
    if (!inWindow(input.at, room)) return false;
    const key = keyOf(input);
    const joinable = this.latest.get(key);
    if (joinable !== undefined && input.at - joinable.at < REACTION_BUCKET_MS) {
      joinable.count += input.count;
      return true;
    }
    const person = this.personRows.get(input.userId) ?? 0;
    if (
      this.gameRows >= this.limits.gameRows ||
      person >= this.limits.personRows
    ) {
      return false;
    }
    const record: OpenRecord = {
      userId: input.userId,
      emoji: input.emoji,
      cell: input.cell,
      count: input.count,
      afterSeq: input.afterSeq,
      at: input.at,
    };
    this.open.push(record);
    this.latest.set(key, record);
    this.gameRows += 1;
    this.personRows.set(input.userId, person + 1);
    return true;
  }

  /**
   * Take the records to write: every record whose second has passed at `now`
   * (`at + 1000 <= now`), or every open record for `"all"` (the drain). In the order they
   * opened. A taken record is closed for good: no later reaction joins it.
   */
  take(now: number | "all"): ReactionInput[] {
    const closes = (r: OpenRecord): boolean =>
      now === "all" || r.at + REACTION_BUCKET_MS <= now;
    const taken = this.open.filter(closes);
    if (taken.length === 0) return [];
    this.open = this.open.filter((r) => !closes(r));
    for (const record of taken) {
      const key = keyOf(record);
      if (this.latest.get(key) === record) this.latest.delete(key);
    }
    return taken.map((r) => ({
      userId: r.userId,
      emoji: r.emoji,
      cell: r.cell,
      count: r.count,
      afterSeq: r.afterSeq,
      at: r.at,
    }));
  }
}
