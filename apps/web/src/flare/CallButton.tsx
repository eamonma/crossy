// The call button (design/solve/FLARE.md F1, F3, F5, F6): the last stamp in the reaction row, set
// apart from the emoji by a rule (ReactionTray's `trailing`). Its face is your own square, your
// initial on your colour, as the room's bar draws you (roomFaces.tsx SelfSquare), so it reads as
// "me". Holding it fills the stamp from the foot up in your colour, tracking the finger for the
// half second it takes; let go early and it drains. Once sent, the square rests dimmed for about
// eight seconds and says so to a screen reader.
import { Copy } from "@crossy/copy/web";
import type { CSSProperties } from "react";
import { identityColor } from "../ui/identityRoster";
import { initialInk } from "../ui/initialInk";
import { cn } from "@/lib/utils";
import type { Call } from "./useCall";

export function CallButton({
  call,
  face,
  isDark,
  keyName,
  disabled = false,
  className,
}: {
  call: Call;
  /** Your initial and your wire colour; a neutral square until the room names your colour. */
  face: { readonly initial: string; readonly color: string | null };
  isDark: boolean;
  /** The call key's name on a computer, for the tooltip (F6); null where there is no key. */
  keyName: string | null;
  /** Before the room has synced: drawn, so nothing moves when it can send. */
  disabled?: boolean;
  className?: string;
}) {
  const colour =
    face.color === null
      ? "var(--color-sand-9)"
      : identityColor(face.color, isDark);
  const resting = call.state.kind === "resting";
  return (
    <button
      type="button"
      data-state={call.state.kind}
      disabled={disabled}
      className={cn(
        "call-button reaction-stamp hit-target-y relative flex items-center justify-center rounded-2",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
        className,
      )}
      style={
        { width: "2rem", height: "2rem", "--call": colour } as CSSProperties
      }
      aria-label={Copy.room.flare.button}
      aria-description={resting ? Copy.room.flare.resting : undefined}
      title={
        keyName === null
          ? Copy.room.flare.holdHint
          : Copy.room.flare.keyHint({ key: keyName })
      }
      // Keep the board focused, so typing carries on after a press: the click still fires.
      onMouseDown={(e) => e.preventDefault()}
      {...call.button}
    >
      <span className="call-fill" aria-hidden />
      <span
        aria-hidden
        className="call-face flex size-5 items-center justify-center rounded-2 text-caption font-medium shadow-xs"
        style={{ background: colour, color: initialInk(colour, isDark) }}
      >
        {face.initial}
      </span>
    </button>
  );
}
