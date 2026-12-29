// The pill-to-service-worker play contract (D22). One request, one reply. The pill
// hands over the already-extracted {format, document} pair; the worker owns the
// token, the POST, and the new tab, because a content script can do none of those.

import type { PuzzleFormat } from "../envelope";

export const PLAY_REQUEST = "crossy/play" as const;

export interface PlayRequest {
  readonly type: typeof PLAY_REQUEST;
  readonly format: PuzzleFormat;
  readonly document: unknown;
}

/**
 * "signed_out" and "no_permission" both send the solver to the toolbar popup, the
 * invariant path: only its click gesture can sign in or grant the API origin.
 * "network" is retryable from the pill. "rejected" carries the server's named
 * rejection code (PROTOCOL.md section 12); the pill words it (rejection.ts).
 */
export type PlayReply =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "signed_out" | "no_permission" | "network";
    }
  | {
      readonly ok: false;
      readonly reason: "rejected";
      readonly code: string;
    };

// The frame-to-page pill contract, for a site whose puzzle sits in a frame while the pill sits on
// the page. Content scripts cannot address each other, so the worker carries each message inside
// the sender's own tab (relay.ts); the page's own scripts can neither read nor forge one. A `key`
// names one puzzle in one document: a reloaded frame keeps its frame id but never its key.

/** Game frame to worker: this puzzle has been read, or (null) this frame no longer has one. */
export const PILL_REPORT = "crossy/pill/report" as const;
export interface PillReport {
  readonly type: typeof PILL_REPORT;
  readonly key: string | null;
}

/** Worker to the top page: the same, with the frame it came from. */
export const PILL_SHOW = "crossy/pill/show" as const;
export interface PillShow {
  readonly type: typeof PILL_SHOW;
  readonly frameId: number;
  readonly key: string | null;
}

/** Top page to worker: does that frame still hold that puzzle? Answers its extraction or null. */
export const PILL_ASK = "crossy/pill/ask" as const;
export interface PillAsk {
  readonly type: typeof PILL_ASK;
  readonly frameId: number;
  readonly key: string;
}

/** Worker to the game frame: the same question. A frame that does not hold it stays silent. */
export const PILL_HELD = "crossy/pill/held" as const;
export interface PillHeld {
  readonly type: typeof PILL_HELD;
  readonly key: string;
}
