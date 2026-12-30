// What this browser keeps of air hockey for each person who has signed in on it (design/crews/AIR-HOCKEY.md): that they
// have found the mallets, that they have turned the game off, the match that was on when the page went away, and how
// each match against an animal ended. None of it leaves the browser.
import type { KeptMatch, Score } from "./match";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const local = (): Store | undefined =>
  typeof localStorage === "undefined" ? undefined : localStorage;

/** A match as it was written down, with whoever it is against: by the title their animal stands for, or null for a
 * mallet by itself. What is read back may be another build's (match.ts, `Match.from`). */
export interface Written {
  readonly kind: string | null;
  readonly match: KeptMatch;
}
export interface Read {
  readonly kind: string | null;
  readonly match: unknown;
}
export interface Result {
  readonly crewId: string;
  readonly kind: string | null;
  readonly score: Score;
  /** Milliseconds since 1970. */
  readonly endedAt: number;
}
/** What the crew's settings have of it. */
export type HockeyRow = "play" | "turnOff" | "turnOn";

const PARTS = ["found", "off", "match", "results"] as const;
/** Milliseconds for which a match that was stopped can be gone on with. */
const KEEPS = 86_400_000;
export const MOST_RESULTS = 200;

export class HockeyKeeps {
  hasFound: boolean;
  isOn: boolean;
  /** The same list until something changes, for whoever compares. */
  rows: readonly HockeyRow[] = [];
  private readonly heard = new Set<() => void>();

  constructor(
    private readonly you: string,
    private readonly store: Store | undefined = local(),
    private readonly now: () => number = Date.now,
  ) {
    this.hasFound = this.read("found") === true;
    this.isOn = this.read("off") !== true;
    this.say();
  }

  subscribe = (heard: () => void): (() => void) => {
    this.heard.add(heard);
    return () => void this.heard.delete(heard);
  };
  private say(): void {
    this.rows = !this.isOn
      ? ["turnOn"]
      : this.hasFound
        ? ["play", "turnOff"]
        : [];
    for (const heard of this.heard) heard();
  }

  /** The mallets have come to the table, or the rink was asked for. */
  find(): void {
    if (this.hasFound) return;
    this.hasFound = true;
    this.write("found", true);
    this.say();
  }
  turn(on: boolean): void {
    if (this.isOn === on) return;
    this.isOn = on;
    this.write("off", on ? null : true);
    this.say();
  }

  /** The match that was on at this crew's table, for a day. */
  stopped(crewId: string): Read | null {
    const kept = this.read("match") as Record<string, unknown> | null;
    if (kept === null || typeof kept !== "object") return null;
    const { at, kind, match } = kept;
    if (kept["crewId"] !== crewId || typeof at !== "number") return null;
    const since = this.now() - at;
    if (since < 0 || since >= KEEPS) return null;
    return { kind: typeof kind === "string" ? kind : null, match };
  }
  /** Null once there is none to go on with. */
  keep(stopped: Written | null, crewId: string): void {
    this.write(
      "match",
      stopped === null ? null : { crewId, at: this.now(), ...stopped },
    );
  }
  get results(): readonly Result[] {
    const kept = this.read("results");
    return Array.isArray(kept) ? (kept as Result[]) : [];
  }
  ended(score: Score, kind: string | null, crewId: string): void {
    const one: Result = { crewId, kind, score, endedAt: this.now() };
    this.write("results", [...this.results, one].slice(-MOST_RESULTS));
  }
  /** The account is gone, and all of this with it. */
  forget(): void {
    for (const part of PARTS) this.write(part, null);
    [this.hasFound, this.isOn] = [false, true];
    this.say();
  }

  private key(part: (typeof PARTS)[number]): string {
    return `crossy.crew.hockey.${part}.${this.you}`;
  }
  private read(part: (typeof PARTS)[number]): unknown {
    try {
      return JSON.parse(this.store?.getItem(this.key(part)) ?? "null");
    } catch {
      return null;
    }
  }
  private write(part: (typeof PARTS)[number], value: unknown): void {
    try {
      if (value === null) this.store?.removeItem(this.key(part));
      else this.store?.setItem(this.key(part), JSON.stringify(value));
    } catch {
      // A browser that cannot remember has it for as long as the page is open.
    }
  }
}

/** One for each person, so that the floor and the crew's settings have the same. */
const all = new Map<string, HockeyKeeps>();
export function hockeyOf(you: string): HockeyKeeps {
  let keeps = all.get(you);
  if (keeps === undefined) all.set(you, (keeps = new HockeyKeeps(you)));
  return keeps;
}
