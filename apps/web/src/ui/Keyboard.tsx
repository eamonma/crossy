// The on-screen keyboard, mobile's input surface (the grid is a div, not a native input, so no
// system keyboard appears). Each key drives the same store action a hardware key would, through
// the shared keyEffect path, so the two input routes cannot drift. Hidden on desktop, where the
// hardware keyboard and the clue rail take over.
//
// Its geometry is keyboardLayout.ts, its sizes styles.css (.keys): caps one key wide on every row, hit areas that fill their
// cells with no dead gap between them, each at least 44 px tall. A key types on the touch's first
// contact, so a fast pair of thumbs never waits on a lift or loses a key to an overlap, and its cap
// shows the press at once. A click with no touch before it (a keyboard, assistive tech) types too.
import { Copy } from "@crossy/copy/web";
import { CheckIcon, Pencil1Icon } from "@radix-ui/react-icons";
import { useRef } from "react";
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

export function Keyboard({
  onKey,
  disabled = false,
  pencil,
  rebus,
}: {
  /** Receives a single key: an uppercase letter, or "Backspace". */
  onKey: (key: string) => void;
  disabled?: boolean;
  /** Pencil mode (D33) and its toggle. Present with no rebus key, its key takes the slot before Z,
   * opposite backspace and at its width; absent, the slot stays a spacer. */
  pencil?: { on: boolean; onToggle: () => void } | undefined;
  /** The rebus key (design/solve/REBUS.md R1): present, it takes the slot before Z, as iOS and
   * Android put it, and pencil keeps its toggle in the room's bar. While an entry is open it is
   * Done, a check mark (R12). */
  rebus?: { open: boolean; onPress: () => void } | undefined;
}) {
  // The Toaster rides above the keys, never over them (keysInset.ts).
  const ref = useRef<HTMLDivElement>(null);
  useKeysInset(ref);
  // The key a touch last typed, and when: the click that touch ends in types nothing more.
  const touched = useRef<{ key: EventTarget; at: number } | null>(null);

  const act = (slot: KeySlot) => {
    if (slot.kind === "letter") onKey(slot.key);
    else if (slot.kind === "delete") onKey("Backspace");
    else if (slot.kind === "pencil") pencil?.onToggle();
    else if (slot.kind === "rebus") rebus?.onPress();
  };
  const lead =
    rebus !== undefined ? "rebus" : pencil !== undefined ? "pencil" : null;
  const release = (e: PointerEvent<HTMLButtonElement>) => {
    delete e.currentTarget.dataset["pressed"];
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
      act(slot);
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
      {keyRows(lead).map((row, i) => (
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
            if (slot.kind === "rebus" && rebus !== undefined)
              return (
                <button
                  key="rebus"
                  type="button"
                  className="key"
                  style={cell(slot)}
                  disabled={disabled}
                  aria-label={
                    rebus.open
                      ? Copy.solve.rebus.commit
                      : Copy.solve.rebus.start
                  }
                  {...handlers(slot)}
                >
                  <span
                    data-cap=""
                    className={cx(
                      capClass,
                      rebus.open && "rebus-open border-transparent",
                    )}
                  >
                    {rebus.open ? (
                      <CheckIcon width={20} height={20} aria-hidden />
                    ) : (
                      // The legend is sentence case in the catalog; the capitals are styling.
                      <span className="rebus-legend" aria-hidden>
                        {Copy.solve.rebus.legend}
                      </span>
                    )}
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
