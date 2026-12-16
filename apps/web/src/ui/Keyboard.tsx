// The on-screen keyboard, mobile's input surface (the grid is a div, not a native input, so no
// system keyboard appears). Each key drives the same store action a hardware key would, through
// the shared keyEffect path, so the two input routes cannot drift. Hidden on desktop, where the
// hardware keyboard and the clue rail take over.
//
// Its geometry is keyboardLayout.ts, its sizes styles.css (.keys): caps one key wide on every row, hit areas that fill their
// cells with no dead gap between them, each at least 44 px tall. A key types on the touch's first
// contact, so a fast pair of thumbs never waits on a lift or loses a key to an overlap, and its cap
// shows the press at once. A click with no touch before it (a keyboard, assistive tech) types too.
// Delete held down repeats, as a phone's own does; letters never do.
import { Copy } from "@crossy/copy/web";
import { Pencil1Icon } from "@radix-ui/react-icons";
import { useEffect, useRef } from "react";
import type { CSSProperties, PointerEvent, MouseEvent } from "react";
import { cx } from "./primitives";
import { useKeysInset } from "./keysInset";
import { keyRows } from "./keyboardLayout";
import type { KeySlot } from "./keyboardLayout";

/** Backspace glyph, drawn inline (Radix ships no backspace icon), tinted to the current text. */
function BackspaceGlyph() {
  return (
    <svg width={22} height={22} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7 6-7Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M17 9.5 12.5 14M12.5 9.5 17 14"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A click this soon after the same key's touch is that touch's own click, already typed. */
const CLICK_AFTER_TOUCH_MS = 1000;

/** Delete held this long starts to repeat: past a deliberate tap, short of a wait. */
export const DELETE_HOLD_MS = 400;

/** A repeating delete's beat, about twelve a second: quick, still easy to lift in time. */
export const DELETE_REPEAT_MS = 80;

export function Keyboard({
  onKey,
  disabled = false,
  pencil,
  deleteRepeats,
}: {
  /** Receives a single key: an uppercase letter, or "Backspace". */
  onKey: (key: string) => void;
  disabled?: boolean;
  /** Whether a held delete has more to delete, asked before each repeat: false once the cursor's
   * word has nothing left (input/actions.ts, deleteLeftInWord). Absent, a hold repeats until the
   * lift. */
  deleteRepeats?: (() => boolean) | undefined;
  /** Pencil mode (D33) and its toggle. Present, its key takes the empty slot before Z, opposite
   * backspace and at its width, as iOS puts REBUS there; absent, the slot stays a spacer. */
  pencil?: { on: boolean; onToggle: () => void } | undefined;
}) {
  // The Toaster rides above the keys, never over them (keysInset.ts).
  const ref = useRef<HTMLDivElement>(null);
  useKeysInset(ref);
  // The key a touch last typed, and when: the click that touch ends in types nothing more.
  const touched = useRef<{ key: EventTarget; at: number } | null>(null);
  // A held delete's repeat: its key, and the timer that runs it (the wait, then the beat). The
  // timer reads the latest props, so each repeat acts on the board as it stands.
  const repeat = useRef<{ key: EventTarget; timer: number } | null>(null);
  const latest = useRef({ onKey, deleteRepeats });
  useEffect(() => {
    latest.current = { onKey, deleteRepeats };
  });
  const stopRepeat = () => {
    if (repeat.current === null) return;
    window.clearTimeout(repeat.current.timer);
    window.clearInterval(repeat.current.timer);
    repeat.current = null;
  };
  const startRepeat = (key: EventTarget) => {
    const tick = () => {
      const { onKey: type, deleteRepeats: more } = latest.current;
      if (more !== undefined && !more()) stopRepeat();
      else type("Backspace");
    };
    const held = { key, timer: 0 };
    held.timer = window.setTimeout(() => {
      if (repeat.current !== held) return;
      tick();
      if (repeat.current === held)
        held.timer = window.setInterval(tick, DELETE_REPEAT_MS);
    }, DELETE_HOLD_MS);
    repeat.current = held;
  };
  // A key that goes dead, or leaves, ends a hold.
  useEffect(() => {
    if (disabled) stopRepeat();
  }, [disabled]);
  useEffect(() => stopRepeat, []);

  const act = (slot: KeySlot) => {
    if (slot.kind === "letter") onKey(slot.key);
    else if (slot.kind === "delete") onKey("Backspace");
    else if (slot.kind === "pencil") pencil?.onToggle();
  };
  const release = (e: PointerEvent<HTMLButtonElement>) => {
    delete e.currentTarget.dataset["pressed"];
    if (repeat.current?.key === e.currentTarget) stopRepeat();
    // The click follows the lift, not the press: time the window from here, so a key held
    // longer than it still types once.
    const t = touched.current;
    if (t !== null && t.key === e.currentTarget) t.at = performance.now();
  };
  const handlers = (slot: KeySlot) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (disabled || e.button !== 0) return;
      e.currentTarget.dataset["pressed"] = "";
      touched.current = { key: e.currentTarget, at: performance.now() };
      // Any new touch ends a held delete, so two thumbs never interleave a run with a letter.
      stopRepeat();
      act(slot);
      if (slot.kind === "delete") startRepeat(e.currentTarget);
    },
    onPointerUp: release,
    onPointerCancel: release,
    onPointerLeave: release,
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      const t = touched.current;
      touched.current = null;
      if (
        t !== null &&
        t.key === e.currentTarget &&
        performance.now() - t.at < CLICK_AFTER_TOUCH_MS
      )
        return;
      if (!disabled) act(slot);
    },
  });

  const cell = (slot: KeySlot): CSSProperties => ({
    gridColumn: `span ${slot.span}`,
  });
  const capClass =
    "key-cap rounded-3 bg-panel border border-border shadow-sm flex items-center justify-center";

  return (
    <div
      ref={ref}
      className="keys md:hidden bg-background border-t border-border font-sans text-lead text-text"
      aria-label={Copy.solve.keys.keyboard}
    >
      {keyRows(pencil !== undefined).map((row, i) => (
        <div key={i} className="keys-row">
          {row.map((slot) => {
            if (slot.kind === "spacer")
              return (
                <span
                  key="spacer"
                  data-spacer=""
                  style={cell(slot)}
                  aria-hidden
                />
              );
            if (slot.kind === "pencil" && pencil !== undefined)
              return (
                <button
                  key="pencil"
                  type="button"
                  className="key"
                  style={cell(slot)}
                  disabled={disabled}
                  aria-label={Copy.solve.pencil.name}
                  aria-pressed={pencil.on}
                  {...handlers(slot)}
                >
                  <span
                    data-cap=""
                    className={cx(
                      capClass,
                      pencil.on && "pencil-on border-transparent",
                    )}
                  >
                    <Pencil1Icon width={20} height={20} aria-hidden />
                  </span>
                </button>
              );
            if (slot.kind === "delete")
              return (
                <button
                  key="delete"
                  type="button"
                  className="key"
                  style={cell(slot)}
                  disabled={disabled}
                  aria-label={Copy.solve.keys.delete}
                  {...handlers(slot)}
                >
                  <span data-cap="" className={capClass}>
                    <BackspaceGlyph />
                  </span>
                </button>
              );
            return (
              <button
                key={slot.key}
                type="button"
                className="key"
                style={cell(slot)}
                data-flank={slot.flank}
                disabled={disabled}
                {...handlers(slot)}
              >
                <span data-cap="" className={capClass}>
                  {slot.key}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
