// The pairing screen's loop (PROTOCOL.md §12b steps 1 and 3). The TV asks for a code and shows it,
// then polls every 2 s until a member redeems the code from inside the room, when the poll carries
// the seat's token and the loop hands the seat over and stops.
//
// The API is the TV's clock for the code: a code past its ten minutes, or spent, polls `404`, and the
// loop asks for a new one, so a TV left on the pairing screen always shows a live code. A rate limit
// waits out its `Retry-After`; a TV that cannot get a code says so and tries again, more slowly each
// time. The poll secret stays in this loop and is never shown.
import { SCREEN_POLL_INTERVAL_MS } from "@crossy/protocol";
import { pollPairing, requestPairing } from "./seatApi";
import type { Fetch, Pairing } from "./seatApi";
import type { StoredSeat } from "./seatStorage";

/** What the pairing screen draws. */
export type PairingView =
  | { readonly kind: "asking" }
  | { readonly kind: "showing"; readonly code: string }
  | { readonly kind: "offline" }
  | { readonly kind: "paired" };

export interface PairingClock {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

export interface PairingLoop {
  view(): PairingView;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

/** Waits between tries for a code, while the API cannot be reached. */
const OFFLINE_MS = [5_000, 10_000, 20_000, 30_000, 60_000] as const;

const windowClock: PairingClock = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (id) => window.clearTimeout(id),
};

export function createPairing(opts: {
  apiBase: string;
  fetch: Fetch;
  onPaired: (seat: StoredSeat) => void;
  clock?: PairingClock;
}): PairingLoop {
  const clock = opts.clock ?? windowClock;
  const listeners = new Set<() => void>();
  let view: PairingView = { kind: "asking" };
  let pairing: Pairing | null = null;
  let timer: number | null = null;
  let misses = 0;
  let done = false;

  const show = (next: PairingView) => {
    if (JSON.stringify(next) === JSON.stringify(view)) return;
    view = next;
    for (const fn of [...listeners]) fn();
  };

  const after = (ms: number, fn: () => void) => {
    if (done) return;
    if (timer !== null) clock.clearTimeout(timer);
    timer = clock.setTimeout(() => {
      timer = null;
      if (!done) fn();
    }, ms);
  };

  const ask = async () => {
    const r = await requestPairing(opts.apiBase, opts.fetch);
    if (done) return;
    if (!r.ok) {
      pairing = null;
      show({ kind: "offline" });
      const wait =
        OFFLINE_MS[Math.min(misses, OFFLINE_MS.length - 1)] ?? 60_000;
      misses += 1;
      after(Math.max(wait, r.retryAfterMs ?? 0), () => void ask());
      return;
    }
    misses = 0;
    pairing = r.pairing;
    show({ kind: "showing", code: r.pairing.code });
    after(SCREEN_POLL_INTERVAL_MS, () => void poll());
  };

  const poll = async () => {
    const current = pairing;
    if (current === null) return void ask();
    const r = await pollPairing(opts.apiBase, current, opts.fetch);
    if (done || pairing !== current) return;
    switch (r.status) {
      case "paired":
        done = true;
        pairing = null;
        show({ kind: "paired" });
        opts.onPaired(r.seat);
        return;
      case "gone":
        pairing = null;
        return void ask();
      case "wait":
        return after(
          Math.max(SCREEN_POLL_INTERVAL_MS, r.retryAfterMs ?? 0),
          () => void poll(),
        );
      case "pending":
      case "failed":
        return after(SCREEN_POLL_INTERVAL_MS, () => void poll());
    }
  };

  void ask();

  return {
    view: () => view,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      done = true;
      pairing = null;
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
      listeners.clear();
    },
  };
}
