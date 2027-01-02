// The browser's own menu of choices in the app's field, so a phone opens its own picker.
import * as React from "react";
import { ChevronDownIcon } from "@radix-ui/react-icons";

import { cn } from "@/lib/utils";

function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span
      data-slot="select"
      className={cn("relative block min-w-0", className)}
    >
      <select
        className="h-[2.25rem] w-full min-w-0 appearance-none truncate rounded-lg border border-input bg-panel pr-6 pl-2 text-body text-text transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 aria-invalid:border-destructive md:text-ui pointer-coarse:h-[2.75rem] dark:bg-input/30"
        {...props}
      />
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-text-muted"
      />
    </span>
  );
}

export { Select };
