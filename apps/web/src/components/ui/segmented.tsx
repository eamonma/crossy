// A choice between a few, all of them in sight: one sand track, and the chosen one raised on it.
// `Segmented` is the whole control. The track and its options stand on their own for a choice that
// needs more than a name in an option, or that can be taken back.
import * as React from "react";

import { cn } from "@/lib/utils";

function SegmentedTrack({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="segmented"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-4 bg-sand-4 p-0.5",
        className,
      )}
      {...props}
    />
  );
}

/** One of them. Its role is the caller's: a radio, or a button that is pressed. `flush` leaves the room at
 * its sides to what is in it. */
function SegmentedOption({
  chosen,
  flush = false,
  className,
  ...props
}: React.ComponentProps<"button"> & { chosen: boolean; flush?: boolean }) {
  return (
    <button
      type="button"
      data-slot="segmented-option"
      data-chosen={chosen || undefined}
      className={cn(
        "hit-target-y inline-flex h-[1.875rem] items-center gap-1.5 rounded-3 text-ui whitespace-nowrap text-text-muted transition-[background-color,color,box-shadow] duration-150 ease-[var(--ease-out)] outline-none hover:text-text focus-visible:ring-2 focus-visible:ring-focus-ring disabled:opacity-50",
        flush ? "px-0" : "px-3",
        chosen && "bg-panel font-medium text-text shadow-sm",
        className,
      )}
      {...props}
    />
  );
}

function Segmented<T extends string>({
  ariaLabel,
  ariaLabelledBy,
  value,
  options,
  onChange,
  wrap = false,
}: {
  ariaLabel?: string;
  ariaLabelledBy?: string;
  value: T;
  options: readonly { value: T; label: string; title?: string }[];
  onChange: (next: T) => void;
  /** Lay the options on more lines when they outrun the row: a long list on a phone. */
  wrap?: boolean;
}) {
  const index = options.findIndex((o) => o.value === value);
  function move(delta: number, from: HTMLElement): void {
    const n = options.length;
    const next = options[(((index + delta) % n) + n) % n];
    if (next === undefined) return;
    onChange(next.value);
    from.parentElement
      ?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)
      ?.focus();
  }
  return (
    <SegmentedTrack
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={wrap ? "flex-wrap justify-end" : undefined}
    >
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <SegmentedOption
            key={option.value}
            chosen={chosen}
            role="radio"
            aria-checked={chosen}
            tabIndex={chosen ? 0 : -1}
            title={option.title}
            data-value={option.value}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => {
              const by = {
                ArrowRight: 1,
                ArrowDown: 1,
                ArrowLeft: -1,
                ArrowUp: -1,
              }[e.key];
              if (by === undefined) return;
              e.preventDefault();
              move(by, e.currentTarget);
            }}
          >
            {option.label}
          </SegmentedOption>
        );
      })}
    </SegmentedTrack>
  );
}

export { Segmented, SegmentedOption, SegmentedTrack };
