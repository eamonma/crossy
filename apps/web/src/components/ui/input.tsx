import * as React from "react";

import { cn } from "@/lib/utils";

function Input({
  className,
  type,
  variant = "default",
  ...props
}: React.ComponentProps<"input"> & { variant?: "default" | "displayName" }) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        // 32px tall (rem literal: the theme's Radix spacing steps would make h-8 render
        // 48px). text-body on touch viewports keeps iOS from zooming the focused field.
        "h-[2rem] w-full min-w-0 rounded-lg border border-input bg-transparent px-2 py-1 text-body transition-colors outline-none file:inline-flex file:h-[1.5rem] file:border-0 file:bg-transparent file:text-ui file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-ui dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        // Keep the display-name field at 16px at all widths to avoid focus zoom on iOS.
        variant === "displayName" && "h-7 px-3 font-sans md:text-body",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
