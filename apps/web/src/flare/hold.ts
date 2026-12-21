// The call button's hold and rest (design/solve/FLARE.md F3, F5, F6): a pure machine over an
// explicit clock. The button and the desktop key drive the same machine, so one rest covers both.
//
// idle --press--> holding --elapsed >= 500 ms--> resting (sends) --elapsed >= rest--> idle
// holding --release early--> idle (the hold hint) ; holding --cancel--> idle (quietly)
// idle --activate (assistive, keyboard on the button)--> resting (sends at once)
//
// A press while resting is ignored, and so is its release: the rest is visible on the button.

/** How long a hold takes to send (F3). */
export const FLARE_HOLD_MS = 500;
/** How long the button rests after sending (F5): longer than the server's 5 s limit, on purpose. */
export const FLARE_REST_MS = 8000;

export type HoldState =
  | { readonly kind: "idle" }
  | { readonly kind: "holding"; readonly since: number }
  | { readonly kind: "resting"; readonly until: number };

export type HoldEvent =
  /** A pointer down on the button, or the call key down. */
  | { readonly type: "press"; readonly at: number }
  /** The pointer or the key let go. */
  | { readonly type: "release"; readonly at: number }
  /** The pointer left, was cancelled, or the button went away: nothing, and no hint. */
  | { readonly type: "cancel"; readonly at: number }
  /** A screen reader, switch, voice or keyboard activation of the button: deliberate already. */
  | { readonly type: "activate"; readonly at: number }
  /** Time passed: the hold or the rest may have run out. */
  | { readonly type: "elapsed"; readonly at: number };

export interface HoldOutput {
  readonly state: HoldState;
  /** Send the call now. */
  readonly send: boolean;
  /** Show the hold hint: the press was let go before it sent. */
  readonly hint: boolean;
}

export const HOLD_IDLE: HoldState = { kind: "idle" };

const out = (state: HoldState, send = false, hint = false): HoldOutput => ({
  state,
  send,
  hint,
});

export function holdStep(state: HoldState, e: HoldEvent): HoldOutput {
  // A rest runs out on any event past its end, then the event applies to the idle button. A press
  // made during the rest was ignored, so a hold across its end has to start again.
  if (state.kind === "resting") {
    if (e.at < state.until) return out(state);
    if (e.type === "elapsed" || e.type === "release" || e.type === "cancel")
      return out(HOLD_IDLE);
    return holdStep(HOLD_IDLE, e);
  }
  switch (e.type) {
    case "press":
      return state.kind === "idle"
        ? out({ kind: "holding", since: e.at })
        : out(state);
    case "activate":
      return state.kind === "idle" ? rest(e.at) : out(state);
    case "elapsed":
      return state.kind === "holding" && e.at - state.since >= FLARE_HOLD_MS
        ? rest(e.at)
        : out(state);
    case "release":
      return state.kind === "holding"
        ? e.at - state.since >= FLARE_HOLD_MS
          ? rest(e.at)
          : out(HOLD_IDLE, false, true)
        : out(state);
    case "cancel":
      return out(HOLD_IDLE);
  }
}

function rest(at: number): HoldOutput {
  return out({ kind: "resting", until: at + FLARE_REST_MS }, true);
}

/** How far the hold has filled, 0 to 1 (F3's visible fill); 0 when not holding. */
export function holdProgress(state: HoldState, now: number): number {
  if (state.kind !== "holding") return 0;
  return Math.min(1, Math.max(0, (now - state.since) / FLARE_HOLD_MS));
}

/** When the machine next changes by itself, or null when it waits on a person. */
export function holdDeadline(state: HoldState): number | null {
  if (state.kind === "holding") return state.since + FLARE_HOLD_MS;
  if (state.kind === "resting") return state.until;
  return null;
}
