// The keyboard-teaching chip (Wave 7.3, owner-requested always-on affordance), and the keycap of
// the keyboard shortcuts list (shortcuts/ShortcutList.tsx). It reads as quiet UI
// chrome, the register of a macOS menu's shortcut glyph, never a shouting badge: a hairline sand
// chip with a mono glyph. One recipe so the two direct-key hints in the tray, the tray's `/` hint,
// and every HUD slot label are the same object. Heights are rem literals on purpose (Radix spacing
// inflates a Tailwind control height in this app; see MEMORY radix-spacing-inflates-shadcn-heights).
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** sm is the tray and ring's glyph chip; md is a row in the keyboard shortcuts list, where a cap
 *  can hold a word (Tab, Space, Backspace). */
const SIZES = {
  sm: { minWidth: "0.95rem", height: "0.95rem", paddingInline: "0.15rem" },
  md: { minWidth: "1.5rem", height: "1.5rem", paddingInline: "0.375rem" },
} as const;

export function Keycap({
  children,
  size = "sm",
  className,
}: {
  children: ReactNode;
  size?: keyof typeof SIZES;
  className?: string | undefined;
}) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "inline-flex items-center justify-center rounded-2 border border-border-strong",
        "bg-sand-2 font-mono leading-none font-medium text-text-subtle",
        size === "sm" ? "text-0" : "text-1",
        "shadow-xs select-none",
        className,
      )}
      style={SIZES[size]}
    >
      {children}
    </kbd>
  );
}
