// A field of more than one line. It is Input, taller, and is made taller still by its corner.
import * as React from "react";

import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block w-full min-w-0 resize-y rounded-lg border border-input bg-transparent px-2 py-1.5 text-body outline-offset-0 transition-colors placeholder:text-muted-foreground disabled:opacity-50 aria-invalid:border-destructive md:text-ui dark:bg-input/30",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
