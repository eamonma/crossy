// How people are drawn in the room's bar and its panels: everyone else as a round face in their
// player colour (identityRoster.ts), you as a square, a crossword square in your colour with your
// initial. The shape alone says which one is you, wherever you appear.
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cx } from "./primitives";
import type { StackMember } from "./primitives";
import { identityColor } from "./identityRoster";
import { initialInk } from "./initialInk";

/** A face in its player colour, round. The away dimming and the stack's ring ride a wrapper, so
 * the Avatar keeps its own shape. */
export function Face({
  member,
  isDark,
  ring = false,
  className,
}: {
  member: StackMember;
  isDark: boolean;
  /** The panel-coloured ring that separates overlapped faces in a stack. */
  ring?: boolean;
  className?: string;
}) {
  const color = identityColor(member.color, isDark);
  return (
    <span
      data-shape="round"
      className={cx(
        "flex shrink-0 rounded-full",
        ring && "ring-2 ring-panel",
        !member.connected && "opacity-55",
        className,
      )}
    >
      <Avatar size="sm" title={member.name}>
        {member.avatarUrl !== null && (
          <AvatarImage src={member.avatarUrl} alt="" />
        )}
        <AvatarFallback
          style={{ background: color, color: initialInk(color, isDark) }}
        >
          {member.initial}
        </AvatarFallback>
      </Avatar>
    </span>
  );
}

/** You: a crossword square in your colour with your initial. 24px in the bar, 32px heading your
 * own panel. */
export function SelfSquare({
  member,
  isDark,
  size = "sm",
}: {
  member: StackMember;
  isDark: boolean;
  size?: "sm" | "lg";
}) {
  const color = identityColor(member.color, isDark);
  return (
    <span
      aria-hidden
      data-shape="square"
      className={cx(
        "flex shrink-0 items-center justify-center rounded-2 font-medium shadow-xs",
        size === "sm" ? "size-5 text-caption" : "size-6 text-ui",
      )}
      style={{ background: color, color: initialInk(color, isDark) }}
    >
      {member.initial}
    </span>
  );
}
