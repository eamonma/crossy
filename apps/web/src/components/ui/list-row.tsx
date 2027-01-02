// A line in a list. Its words stand on the edge of what the list is in, and its ground goes past them, so
// every list in a panel lines up with the panel's own head. What the line is about comes first, one number
// stands at the end, and a second line is there only when there is something to say.
import * as React from "react";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

/** A button, or with `asChild` whatever it holds: a link, or a line nothing happens to. */
function ListRow({
  asChild = false,
  className,
  ...props
}: React.ComponentProps<"button"> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      {...(!asChild && { type: "button" as const })}
      data-slot="list-row"
      className={cn(
        "-mx-2 flex min-h-[2rem] w-[calc(100%+2*var(--spacing-2))] items-baseline gap-x-2 rounded-3 px-2 py-1.5 text-left text-ui text-text outline-none [button&]:hover:bg-fill-quiet",
        "focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset aria-[current=true]:bg-fill-gold-strong disabled:hover:bg-transparent pointer-coarse:min-h-[2.75rem] pointer-coarse:py-3",
        className,
      )}
      {...props}
    />
  );
}

/** What it is known by, where that is a short name of one width: 45A. */
function ListRowTag({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "min-w-[2rem] flex-none font-medium tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

/** What it says, and a note under it. */
function ListRowText({
  note,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { note?: React.ReactNode }) {
  return (
    <span className={cn("min-w-0 flex-1", className)} {...props}>
      {children}
      {note !== undefined && note !== null && (
        <span className="block text-caption text-text-muted">{note}</span>
      )}
    </span>
  );
}

/** The one number at the end, or a word. */
function ListRowEnd({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "ml-auto flex-none text-caption text-text-muted tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { ListRow, ListRowEnd, ListRowTag, ListRowText };
