// The on-screen keyboard, mobile's input surface (the grid is a div, not a native input, so no
// system keyboard appears). Each key drives the same store action a hardware key would, through
// the shared keyEffect path, so the two input routes cannot drift. Hidden on desktop, where the
// hardware keyboard and the clue rail take over. Keys meet the 44px touch-target floor.
import { Copy } from "@crossy/copy/web";
import { Pencil1Icon } from "@radix-ui/react-icons";
import { useRef } from "react";
import { cx } from "./primitives";
import { useKeysInset } from "./keysInset";

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"] as const;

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

export function Keyboard({
  onKey,
  disabled = false,
  pencil,
}: {
  /** Receives a single key: an uppercase letter, or "Backspace". */
  onKey: (key: string) => void;
  disabled?: boolean;
  /** Pencil mode (D33) and its toggle. Present, its key takes the empty slot before Z, opposite
   * backspace and at its width, as iOS puts REBUS there; absent, the slot stays a spacer. */
  pencil?: { on: boolean; onToggle: () => void } | undefined;
}) {
  // The Toaster rides above the keys, never over them (keysInset.ts).
  const ref = useRef<HTMLDivElement>(null);
  useKeysInset(ref);
  const keyClass = cx(
    "flex-1 min-w-0 h-11 rounded-3 bg-panel border border-border shadow-sm",
    "font-sans text-lead text-text select-none",
    "active:bg-sand-4 transition-colors disabled:opacity-40",
  );

  return (
    <div
      ref={ref}
      className="md:hidden flex flex-col gap-1.5 px-1.5 pt-2 pb-[max(env(safe-area-inset-bottom),8px)] bg-background border-t border-border"
      aria-label={Copy.solve.keys.keyboard}
    >
      {ROWS.map((row, i) => (
        <div key={row} className="flex gap-1.5 justify-center">
          {i === 2 &&
            (pencil === undefined ? (
              <span className="w-4 shrink-0" aria-hidden />
            ) : (
              <button
                type="button"
                disabled={disabled}
                onClick={pencil.onToggle}
                aria-label={Copy.solve.pencil.name}
                aria-pressed={pencil.on}
                className={cx(
                  keyClass,
                  "key-wide flex items-center justify-center",
                  pencil.on && "pencil-on border-transparent",
                )}
              >
                <Pencil1Icon width={20} height={20} aria-hidden />
              </button>
            ))}
          {row.split("").map((letter) => (
            <button
              key={letter}
              type="button"
              disabled={disabled}
              onClick={() => onKey(letter)}
              className={keyClass}
            >
              {letter}
            </button>
          ))}
          {i === 2 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onKey("Backspace")}
              aria-label={Copy.solve.keys.delete}

              className={cx(
                keyClass,
                "key-wide flex items-center justify-center",
              )}
            >
              <BackspaceGlyph />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
