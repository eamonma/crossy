// One of a few choices that need more than a word: a picture over its name, or a line under it. The radio
// button is the whole card, unseen and under its words, so a press anywhere on the card is a press on it.
import * as React from "react";

import { cn } from "@/lib/utils";

function ChoiceCard({
  picture,
  says,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & {
  /** Drawn over the name, for the eye alone. */
  picture?: React.ReactNode;
  says?: React.ReactNode;
}) {
  return (
    <label
      data-slot="choice-card"
      className={cn(
        "relative flex cursor-pointer touch-manipulation flex-col justify-center rounded-4 border border-border px-3 py-2 text-ui text-text has-checked:border-text has-checked:bg-fill-gold has-checked:ring-1 has-checked:ring-text has-checked:ring-inset has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring not-has-checked:hover:bg-fill-quiet",
        picture !== undefined && "items-center gap-1 px-1 py-3 text-center",
        className,
      )}
    >
      <input
        type="radio"
        className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
        {...props}
      />
      {picture !== undefined && (
        <span aria-hidden className="relative">
          {picture}
        </span>
      )}
      <span className="relative font-medium">{children}</span>
      {says !== undefined && (
        <span className="relative text-caption text-text-muted">{says}</span>
      )}
    </label>
  );
}

export { ChoiceCard };
