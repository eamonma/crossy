// Hold-to-propose (the UX spec, beat 1): in a multiplayer room the Check control is press-and-hold,
// not a confirm dialog. A ~600 ms hold with a fill animation completes the intent; releasing early
// cancels cleanly. The hold works by pointer (mouse and touch) AND by keyboard (hold Enter or Space
// on the focused button), and the button says Hold beside its label, so that a short press is not met
// with nothing. A screen reader cannot hold, so its one press asks at once. Escape cancels an
// in-progress hold from inside the control (not only via a Radix unmount).
// Focus is never taken by anyone else; this is an ordinary focusable button.
//
// On completion the control holds a brief committed state (Wave 15.7): the fill stays full and the
// label reads as sent, so the ~network beat before the vote opens does not look like the button
// ignored you (the fill used to snap straight back). It resets on unmount (the vote opened) or after
// a short fallback window (a proposal that never echoed).
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";

const HOLD_MS = 600;
const COMMITTED_MS = 1400; // the brief held state after completion, before the echo lands

export function HoldButton({
  onComplete,
  disabled = false,
  label,
  face,
  cue = "beside",
  className = "",
  holdMs = HOLD_MS,
}: {
  onComplete: () => void;
  disabled?: boolean;
  /** The resting label, which is also the accessible name: Voice Control answers to what it sees
   * (ACCESSIBILITY.md A7). What a press does, and that a key is held, is the description. */
  label: string;
  /** What is seen in place of the label. */
  face?: ReactNode;
  /** Where Hold stands: at the button's end, or on a line of its own under the label where room is short. */
  cue?: "beside" | "under";
  className?: string;
  holdMs?: number;
}) {
  const [holding, setHolding] = useState(false);
  const [committed, setCommitted] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedRef = useRef(false);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const complete = useCallback(() => {
    clear();
    completedRef.current = true;
    setHolding(false);
    // Hold a brief committed state so the control reads as sent through the network beat; it clears
    // on unmount (the vote opened) or via the fallback timer (a proposal that never echoed).
    setCommitted(true);
    committedTimerRef.current = setTimeout(
      () => setCommitted(false),
      COMMITTED_MS,
    );
    onComplete();
  }, [clear, onComplete]);

  const start = useCallback(() => {
    if (disabled || committed || timerRef.current !== null) return;
    completedRef.current = false;
    setHolding(true);
    timerRef.current = setTimeout(complete, holdMs);
  }, [disabled, committed, holdMs, complete]);

  const cancel = useCallback(() => {
    clear();
    setHolding(false);
  }, [clear]);

  useEffect(
    () => () => {
      clear();
      if (committedTimerRef.current !== null) {
        clearTimeout(committedTimerRef.current);
      }
    },
    [clear],
  );

  return (
    <button
      type="button"
      disabled={disabled}
      data-holding={holding ? "true" : "false"}
      data-committed={committed ? "true" : "false"}
      aria-keyshortcuts="Enter Space"
      aria-label={label}
      aria-description={Copy.check.hold.spoken}
      title={Copy.check.hold.tooltip}

      className={`hold-btn relative isolate inline-flex items-center overflow-hidden rounded-3 border border-border bg-secondary px-3 text-caption font-medium text-text disabled:opacity-50 ${
        cue === "under" ? "flex-col py-0.75" : "h-[1.75rem] gap-2"
      } ${className}`}
      style={{ ["--hold-ms" as string]: `${holdMs}ms` }}
      onPointerDown={(e) => {
        // Primary button / touch only; keep the press even if the pointer wanders a little.
        if (e.button !== 0 && e.pointerType === "mouse") return;
        start();
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        // Escape cancels an in-progress hold from inside the control (U10 accessible activation path).
        if (e.key === "Escape") {
          if (!completedRef.current) cancel();
          return;
        }
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault(); // Space would scroll; Enter would fire a click
        if (e.repeat) return;
        start();
      }}
      onKeyUp={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault(); // Some browsers make a click of Space as it comes up
        // The timer owns completion; a release before it fires cancels.
        if (!completedRef.current) cancel();
      }}
      onBlur={cancel}
      // A mouse's or a finger's click counts its presses, and a key's is stopped above. One with no count is
      // a screen reader's, a switch's or a voice's, which cannot hold and was meant.
      onClick={(e) => {
        if (e.detail === 0 && !committed) complete();
      }}
    >
      {/* The fill sweeps left-to-right over the hold window; it is the affordance, so it stays under
          reduced motion (styles.css keeps the transition, just linear). Behind the label (-z). */}
      <span
        aria-hidden
        className="hold-fill absolute inset-0 -z-10 bg-gold-8"
      />
      {/* The label is in the middle while there is room for as much on its left as Hold takes. */}
      {cue === "beside" && <span className="flex-1" />}
      <span className="flex min-h-4 shrink-0 items-center whitespace-nowrap">
        {face ?? label}
      </span>
      {/* For the eye: a screen reader has the description. A button that is off says why under it. */}
      <span aria-hidden className="flex-1 text-right text-text-muted">
        {!disabled && Copy.check.hold.cue}
      </span>
    </button>
  );
}
