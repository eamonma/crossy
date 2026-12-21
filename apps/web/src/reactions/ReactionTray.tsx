// The persistent mini-tray (Wave 7.3). It reads as a small set of rubber stamps set beside the
// puzzle, not a chat feature: a quiet sand strip of the five send-set emoji, each a stamp you press
// to react at your current cell. It teaches its own shortcuts without shouting: the `/` leader hint
// leads the strip, and the two direct-key slots (slots 1 and 2) wear their `!` and `?` keycaps. The strip
// renders the caller's resolved personal set (§12), so it reshapes to a user's five with no edit here.
import type { ReactNode } from "react";
import { Copy } from "@crossy/copy/web";
import { LEADER_KEY } from "./reactionSet";
import type { ReactionOption } from "./reactionSet";
import { Keycap } from "./Keycap";
import { useHoldPress } from "./useHoldPress";
import type { ReactionHold } from "./useHoldPress";
import { cn } from "@/lib/utils";

/** The tray's row under the board: its gap and its centring. Every room state draws this row,
 * the loading shell's placeholder and the finished room's held slot included, so the board,
 * centred with the row on a desk, never moves when the tray arrives. */
export const TRAY_ROW = "mt-3 flex shrink-0 justify-center md:mt-4";

export function ReactionTray({
  options,
  onReact,
  disabled = false,
  hold,
  trailing,
  className,
}: {
  /** The caller's resolved reaction options in slot order (the personal set, §12). */
  options: readonly ReactionOption[];
  /** Fire the emoji at the caller's current cursor cell (rate-capped inside the model). */
  onReact: (emoji: string) => void;
  disabled?: boolean;
  /** On a completed board: a tap sends one, a hold streams the finish spam (PROTOCOL.md §9). */
  hold?: ReactionHold | undefined;
  /** What ends the row past a rule, set apart from the emoji: the call button
   * (design/solve/FLARE.md F1), where the room has one. */
  trailing?: ReactNode;
  className?: string;
}) {
  const press = useHoldPress(hold, onReact);
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1 rounded-3 border border-border bg-panel px-1.5 py-1 shadow-sm",
        disabled && "opacity-45",
        className,
      )}
      aria-label={Copy.room.reactions.tray}
    >
      {/* The leader hint: the `/` keycap that opens the radial HUD, set off by a hairline rule so it
          reads as a legend for the strip, not a sixth stamp. */}
      <span
        className="flex items-center gap-1 pr-1"
        title={Copy.room.reactions.ringHint({ key: LEADER_KEY })}
      >
        <Keycap>/</Keycap>
      </span>
      <span aria-hidden className="mr-0.5 h-4 w-px bg-border" />
      {options.map((option) => (
        <button
          // Keyed on the slot (its fixed key), not the emoji: a live set change re-renders the
          // stamp in place rather than remounting the strip.
          key={option.leaderKey}
          type="button"
          disabled={disabled}
          // Keep the board focused so the keyboard paths keep working after a click: preventing the
          // mousedown default stops the button stealing focus, while the click still fires.
          onMouseDown={(e) => e.preventDefault()}
          {...press(option.emoji)}
          title={hold === undefined ? undefined : Copy.room.reactions.holdHint}
          className={cn(
            // A 32 px stamp with a 44 px tap box, up and down only (hit-target-y, styles.css).
            "reaction-stamp hit-target-y flex items-center justify-center rounded-2",
            "leading-none transition-[transform,background-color] duration-100 ease-[var(--ease-out)]",
            "hover:bg-sand-3 active:scale-90 disabled:pointer-events-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
          )}
          style={{ width: "2rem", height: "2rem", fontSize: "1.15rem" }}
          aria-label={Copy.room.reactions.send({ emoji: option.emoji })}
        >
          <span aria-hidden>{option.emoji}</span>
          {option.directKey !== undefined && (
            // The direct-key hint rides the stamp's lower-right corner, a keycap the size of the
            // presence pucks so it never competes with the emoji it annotates.
            <span className="pointer-events-none absolute -bottom-1 -right-1">
              <Keycap>{option.directKey}</Keycap>
            </span>
          )}
        </button>
      ))}
      {trailing !== undefined && trailing !== null && (
        <>
          <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />
          {trailing}
        </>
      )}
    </div>
  );
}
