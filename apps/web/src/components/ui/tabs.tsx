// A row of names over one place, each bringing its own view to the front. It is the look and the roles:
// what the arrow keys do, and what a drag does, is the row's own.
import * as React from "react";

import { cn } from "@/lib/utils";

function Tabs({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      role="tablist"
      data-slot="tabs"
      className={cn("flex min-w-0 items-stretch", className)}
      {...props}
    />
  );
}

function Tab({
  selected,
  className,
  ...props
}: React.ComponentProps<"button"> & { selected: boolean }) {
  return (
    <button
      type="button"
      role="tab"
      data-slot="tab"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      className={cn(
        "relative min-w-0 truncate px-3 text-ui font-medium text-text-muted outline-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 hover:text-text focus-visible:rounded-3 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset",
        selected && "text-text after:bg-text",
        className,
      )}
      {...props}
    />
  );
}

export { Tab, Tabs };
