// Leaving a crew. The crew is gone from every list at once, and the server hears of it only once the time
// to undo it has passed, so that Undo brings back everything: the place, the colour, how long somebody
// has been in it, and a crew of one. When this page may not be here to say so later (it is hidden,
// closed or signed out of) or the reader is about to join another crew, the server hears of it at once.
import { Copy } from "@crossy/copy/web";
import { dismissToast, toast } from "@/components/ui/sonner";
import type { Identity } from "../identity";

const C = Copy.crews;

export const UNDO_MS = 8000;

export interface Leaving {
  readonly crewId: string;
  /** What the crew is called, while it is still known. */
  readonly called: string;
  /** The crew's link. Opening it is Undo. */
  readonly link: string;
  readonly identity: Pick<Identity, "getSession" | "onChange">;
  /** Tell the server. It is called once, and has to outlive the page. */
  readonly send: () => Promise<{ readonly ok: boolean }>;
  /** The server would not have it, or never heard: the crew is back. */
  readonly onFailed: () => void;
}

/** The line that says a crew was left. */
export interface Line {
  readonly crew: string;
  readonly onUndo: () => void;
  /** The pointer or the keyboard came onto the line, or went. */
  readonly onHold: (held: boolean) => void;
  /** Somebody put the line away. */
  readonly onAway: () => void;
}
export interface Lines {
  readonly show: (id: string, line: Line) => void;
  readonly hide: (id: string) => void;
  readonly stayed: (crew: string) => void;
  readonly failed: (crew: string) => void;
}

interface Entry extends Leaving {
  readonly line: string;
  clock: ReturnType<typeof setTimeout> | null;
  /** Settled once the server has answered. Null until it is told. */
  told: Promise<void> | null;
  /** The server knows. The crew stays hidden until a list read since then says who is in what. */
  gone: boolean;
}

export class Leavings {
  private entries = new Map<string, Entry>();
  private snapshot: ReadonlySet<string> = new Set();
  private listeners = new Set<() => void>();
  private stopWatching: (() => void) | null = null;
  private lines = 0;

  constructor(private readonly on: Lines) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  /** The crews no list shows. */
  readonly hidden = (): ReadonlySet<string> => this.snapshot;

  leave(leaving: Leaving): void {
    const was = this.entries.get(leaving.crewId);
    if (was !== undefined && !was.gone) return;
    const entry: Entry = {
      ...leaving,
      line: `left-${++this.lines}`,
      clock: null,
      told: null,
      gone: false,
    };
    this.entries.set(entry.crewId, entry);
    this.wait(entry);
    this.on.show(entry.line, {
      crew: entry.called,
      onUndo: () => {
        if (this.undo(entry.crewId)) this.on.stayed(entry.called);
      },
      onHold: (held) => this.hold(entry, held),
      onAway: () => {
        if (this.waits(entry)) void this.send(entry);
      },
    });
    this.changed();
  }

  /** The reader is still in this crew, if the server has not been told otherwise. Says whether so. */
  undo(crewId: string): boolean {
    const entry = this.entries.get(crewId);
    if (entry === undefined || (entry.told !== null && !entry.gone))
      return false;
    const waited = this.waits(entry);
    this.entries.delete(crewId);
    if (waited) this.settle(entry);
    this.changed();
    return waited;
  }

  /** The same for whoever opens a crew's link. */
  undoLink(token: string): void {
    for (const { crewId, link } of [...this.entries.values()])
      if (link.split("/").at(-1) === token) this.undo(crewId);
  }

  /** Tell the server of every crew that was left. Resolves once it has answered for each. */
  readonly sendNow = async (): Promise<void> => {
    await Promise.all(
      [...this.entries.values()].map((entry) => this.send(entry)),
    );
  };

  /** What the server knows by now, to be asked before a list is read. */
  gone(): ReadonlySet<string> {
    return new Set(
      [...this.entries.values()].flatMap((one) =>
        one.gone ? [one.crewId] : [],
      ),
    );
  }
  /** A list was read that the server wrote after it knew of these: it is right about them. */
  readSince(gone: ReadonlySet<string>): void {
    let some = false;
    for (const crewId of gone)
      if (this.entries.get(crewId)?.gone === true)
        some = this.entries.delete(crewId) || some;
    if (some) this.changed();
  }

  /** Whoever left them is no longer who is reading. */
  forgetAll(): void {
    for (const entry of this.entries.values())
      if (this.waits(entry)) this.settle(entry);
    this.entries.clear();
    this.changed();
  }

  private waits(entry: Entry): boolean {
    return this.entries.get(entry.crewId) === entry && entry.told === null;
  }
  private wait(entry: Entry): void {
    entry.clock = setTimeout(() => void this.send(entry), UNDO_MS);
  }
  private hold(entry: Entry, held: boolean): void {
    if (!this.waits(entry)) return;
    if (entry.clock !== null) clearTimeout(entry.clock);
    entry.clock = null;
    if (!held) this.wait(entry);
  }
  /** There is nothing to undo any more. */
  private settle(entry: Entry): void {
    if (entry.clock !== null) clearTimeout(entry.clock);
    entry.clock = null;
    this.on.hide(entry.line);
  }

  private send(entry: Entry): Promise<void> {
    if (entry.told !== null) return entry.told;
    this.settle(entry);
    entry.told = entry
      .send()
      .catch(() => ({ ok: false }))
      .then(({ ok }) => {
        if (this.entries.get(entry.crewId) !== entry) return;
        if (ok) entry.gone = true;
        else {
          this.entries.delete(entry.crewId);
          this.on.failed(entry.called);
          entry.onFailed();
        }
        this.changed();
      });
    this.watch();
    return entry.told;
  }

  private changed(): void {
    this.snapshot = new Set(this.entries.keys());
    this.watch();
    for (const listener of [...this.listeners]) listener();
  }

  /** Listen for the ways this page can end, while there is something the server has not been told. */
  private watch(): void {
    const waiting = [...this.entries.values()].find((one) => one.told === null);
    if (waiting === undefined) {
      this.stopWatching?.();
      this.stopWatching = null;
      return;
    }
    if (this.stopWatching !== null) return;
    // A phone may end a hidden page without another word, so hidden counts as closed.
    const hide = (): void => {
      if (document.visibilityState === "hidden") void this.sendNow();
    };
    const close = (): void => void this.sendNow();
    const you = waiting.identity.getSession()?.userId;
    const stopIdentity = waiting.identity.onChange((session) => {
      if (session?.userId === you) return;
      void this.sendNow();
      this.forgetAll();
    });
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", close);
    this.stopWatching = () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", close);
      stopIdentity();
    };
  }
}

/** This page's. */
export const leavings = new Leavings({
  show: (id, { crew, onUndo, onHold, onAway }) =>
    toast({
      id,
      tone: "neutral",
      message: C.said.left({ crew }),
      action: { label: C.said.undo, onPress: onUndo },
      stands: { onHold, onAway },
    }),
  hide: dismissToast,
  stayed: (crew) =>
    toast({ id: "crew", tone: "neutral", message: C.said.stayed({ crew }) }),
  failed: (crew) =>
    toast({ id: "crew", tone: "error", message: C.error.notLeft({ crew }) }),
});
