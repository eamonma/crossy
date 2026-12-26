// A person's face on a small circle: their initial on their colour, or their photo with a rim of the
// colour round it (the owner's ruling of 2026-12-25), so a photo never hides whose colour is whose. Every
// small round face in a room draws this one. The crew's pages draw their own to the same rule (crews.css,
// `--rim`), and a friend's square on the board rings its photo too (grid/corners.ts).
import type { ComponentProps } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initialInk } from "./initialInk";

export function PersonAvatar({
  initial,
  avatarUrl,
  color,
  isDark,
  size = "sm",
  px,
  letterClass,
  className,
  style,
  ...rest
}: {
  initial: string;
  avatarUrl: string | null;
  /** As painted on this ground (identityRoster.ts), never the wire's. */
  color: string;
  isDark: boolean;
  /** Its width, for a face of no size the row has. The letter and the rim keep their share of it. */
  px?: number | undefined;
  letterClass?: string;
} & Omit<ComponentProps<typeof Avatar>, "color" | "children">) {
  const rim = Math.max(2.5, (px ?? 0) * 0.09);
  return (
    <Avatar
      size={size}
      className={className}
      style={{
        ...style,
        // Behind the photo too, where the letter is gone once the photo has come.
        background: color,
        ...(px !== undefined && { width: px, height: px, fontSize: px * 0.46 }),
      }}
      {...rest}
    >
      {avatarUrl !== null && (
        <AvatarImage
          src={avatarUrl}
          alt=""
          style={{
            inset: rim,
            width: `calc(100% - ${rim * 2}px)`,
            height: `calc(100% - ${rim * 2}px)`,
          }}
        />
      )}
      <AvatarFallback
        {...(letterClass !== undefined && { className: letterClass })}
        style={{
          background: color,
          color: initialInk(color, isDark),
          ...(px !== undefined && {
            fontSize: "1em",
            fontWeight: 600,
            lineHeight: 1,
          }),
        }}
      >
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}
