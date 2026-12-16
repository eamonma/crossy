// A paired TV takes the room off itself (PROTOCOL.md §12b, DELETE /screens/self): quiet words in the
// corner opposite Sound, the slot a member's party screen uses for Leave party mode.
//
// A TV remote has arrows and OK. An arrow with nothing focused lands on Sound (usePartySound); the
// right arrow goes on to Disconnect…, the left comes back. One OK only asks, and the question opens
// on Keep showing: a second press, or a held OK repeating, keeps the room, and re-pairing a TV left
// by accident would need a phone in the room and a new code. The left arrow and OK disconnect. Back
// or a quiet minute puts the question away.
import { useEffect, useId, useRef, useState } from "react";
import type { RefObject } from "react";
import { Copy } from "@crossy/copy/web";

/** How long an unanswered question stays in the corner. */
export const ASK_IDLE_MS = 15_000;

/** What a TV remote's Back sends, across the browsers TVs run. */
const BACK = new Set(["Escape", "GoBack", "BrowserBack"]);

type Phase = "closed" | "asking" | "working" | "failed";

export function TvLeave({
  onLeave,
  sound,
}: {
  /** Take the room off this TV; false if it could not. */
  onLeave: () => Promise<boolean>;
  /** The sound control, the corner's left-hand neighbour. */
  sound: RefObject<HTMLButtonElement | null>;
}) {
  const [phase, setPhase] = useState<Phase>("closed");
  const opener = useRef<HTMLButtonElement | null>(null);
  const confirm = useRef<HTMLButtonElement | null>(null);
  const keep = useRef<HTMLButtonElement | null>(null);
  const ask = useRef<HTMLDivElement | null>(null);
  const was = useRef<Phase>("closed");
  const mounted = useRef(true);
  const id = useId();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Focus follows the question: onto Keep showing when it opens, back to the words when it closes.
  useEffect(() => {
    const before = was.current;
    was.current = phase;
    if (phase === "asking" && before === "closed") keep.current?.focus();
    if (phase === "closed" && before !== "closed") {
      // The question took the focus with it; never take it from anywhere else.
      const at = document.activeElement;
      if (at === null || at === document.body || !document.contains(at))
        opener.current?.focus();
    }
  }, [phase]);

  // An unanswered question goes away by itself; one being answered stays.
  useEffect(() => {
    if (phase !== "asking" && phase !== "failed") return;
    const t = setTimeout(() => setPhase("closed"), ASK_IDLE_MS);
    return () => clearTimeout(t);
  }, [phase]);

  // The remote's arrows across the corner, and Back to put the question away.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const at = document.activeElement;
      // Left to right: Sound, then Disconnect… or the question's two answers.
      const row = [
        sound.current,
        ...(phase === "closed"
          ? [opener.current]
          : [confirm.current, keep.current]),
      ];
      const i = row.indexOf(at as HTMLButtonElement | null);
      if (i >= 0 && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const to = row[e.key === "ArrowLeft" ? i - 1 : i + 1];
        if (to == null) return;
        e.preventDefault();
        to.focus();
      } else if (
        BACK.has(e.key) &&
        phase !== "closed" &&
        phase !== "working" &&
        ask.current?.contains(at)
      ) {
        e.preventDefault();
        setPhase("closed");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, sound]);

  const leave = (): void => {
    if (phase === "working") return;
    setPhase("working");
    void onLeave().then((left) => {
      // Left: the TV is about to show a new code, and this corner goes with the room.
      if (!left && mounted.current) setPhase("failed");
    });
  };

  if (phase === "closed")
    return (
      <button
        ref={opener}
        type="button"
        className="tv-leave"
        onClick={() => setPhase("asking")}
      >
        {Copy.party.disconnect.button}
      </button>
    );

  const working = phase === "working";
  return (
    <div ref={ask} className="tv-leave-ask" role="group" aria-labelledby={id}>
      <p id={id} className="tv-leave-question" aria-live="polite">
        {phase === "failed"
          ? Copy.party.disconnect.failed
          : Copy.party.disconnect.ask}
      </p>
      <button
        ref={confirm}
        type="button"
        className="tv-leave-choice"
        aria-disabled={working || undefined}
        onClick={leave}
      >
        {working
          ? Copy.party.disconnect.working
          : Copy.party.disconnect.confirm}
      </button>
      <button
        ref={keep}
        type="button"
        className="tv-leave-choice"
        aria-disabled={working || undefined}
        onClick={() => {
          if (!working) setPhase("closed");
        }}
      >
        {Copy.party.disconnect.keep}
      </button>
    </div>
  );
}
