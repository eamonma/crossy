import * as React from "react";

import { cn } from "@/lib/utils";

// 32px tall (rem literal: the theme's Radix spacing steps would make h-8 render 48px).
const BOX =
  "h-[2rem] w-full min-w-0 rounded-lg border outline-offset-0 border-input bg-transparent transition-colors dark:bg-input/30";
// text-body on touch viewports keeps iOS from zooming the focused field.
const WORDS =
  "min-w-0 px-2 py-1 text-body placeholder:text-muted-foreground md:text-ui";

function Input({
  className,
  type,
  variant = "default",
  end,
  ...props
}: React.ComponentProps<"input"> & {
  /** `quiet` is a name in a list: words until somebody points at the field or types in it. */
  variant?: "default" | "displayName" | "quiet";
  /** Inside the field, after what is typed: a button that acts on it. */
  end?: React.ReactNode;
}) {
  if (end !== undefined)
    return (
      <span
        data-slot="input-box"
        className={cn(
          BOX,
          "focus-host flex items-center has-[input:disabled]:opacity-50 has-[[aria-invalid=true]]:border-destructive has-[[aria-invalid=true]]:ring-3 has-[[aria-invalid=true]]:ring-destructive/20 dark:has-[[aria-invalid=true]]:border-destructive/50 dark:has-[[aria-invalid=true]]:ring-destructive/40",
          className,
        )}
      >
        <input
          type={type}
          data-slot="input"
          className={cn(WORDS, "h-full flex-1 border-0 bg-transparent")}
          {...props}
        />
        {end}
      </span>
    );
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        BOX,
        WORDS,
        "file:inline-flex file:h-[1.5rem] file:border-0 file:bg-transparent file:text-ui file:font-medium file:text-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        // Keep the display-name field at 16px at all widths to avoid focus zoom on iOS.
        variant === "displayName" && "h-7 px-3 font-sans md:text-body",
        variant === "quiet" &&
          "border-transparent hover:border-input dark:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
